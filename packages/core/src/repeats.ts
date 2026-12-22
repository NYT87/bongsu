// Repeat a published post on a cycle (#247). The upkeep step makes each copy as a plain draft a few days ahead; the
// owner schedules and approves it like any draft, so nothing here publishes or approves.
import { noteFetch, type StepDeps } from "./budget";
import type { Env } from "./env";
import { shiftDate, zoneClock, zoneDate, zoneToUnix } from "./formats/time";
import { notifier } from "./notify";
import { trialModeOf } from "./platforms/instagram";
import { repeatDrafts } from "./texts/notifications";

/** A copy appears as a draft this long before its due time. */
export const REPEAT_LEAD_S = 3 * 86400;
/** Two statements a copy, and D1 caps a run's queries: the rest are made by the next runs, well within the lead. */
export const REPEATS_PER_RUN = 5;

/** The first due time after `afterS` on a cycle of `everyDays` from `fromS` (the first cycle's, never a later copy's),
 *  at the same local time in `tz`: each occurrence is placed from `fromS` on its own, so a daylight-saving change
 *  moves only the one it hits. */
export function nextRepeat(fromS: number, everyDays: number, tz: string, afterS: number): number {
  const at = new Date(fromS * 1000);
  const date = zoneDate(at, tz);
  const time = zoneClock(at, tz);
  for (let k = 1; ; k++) {
    // a wall time that doesn't exist (null) falls back to fixed days
    const s = zoneToUnix(shiftDate(date, k * everyDays), time, tz) ?? fromS + k * everyDays * 86400;
    if (s > afterS) return s;
  }
}

interface Row {
  workspace_id: string;
  item_key: string;
  every_days: number;
  tz: string;
  until_at: number | null;
  times: number | null;
  made: number;
  anchor_at: number;
  next_at: number;
  created_by: string | null;
  i_key: string | null;
  folder: string;
  name: string;
  caption: string | null;
  comment: string | null;
  comment2: string | null;
  alt: string | null;
  media: string | null;
  format: string | null;
  options: string | null;
  account: string;
}

const REPOST_NOTE = "Instagram may show an exact repost to fewer people: change the caption.";

export async function makeRepeats(env: Env, deps: StepDeps): Promise<{ made: number; ended: number }> {
  const nowS = Math.floor(deps.now.getTime() / 1000);
  const { results } = await env.DB.prepare(
    `SELECT r.workspace_id, r.item_key, r.every_days, r.tz, r.until_at, r.times, r.made, r.anchor_at, r.next_at, r.created_by,
            i.item_key AS i_key, i.folder, i.name, i.caption, i.comment, i.comment2, i.alt, i.media, i.format, i.options, i.account
       FROM repeats r JOIN workspaces w ON w.id = r.workspace_id AND w.archived_at IS NULL
       LEFT JOIN plan_items i ON i.workspace_id = r.workspace_id AND i.item_key = r.item_key
      WHERE r.next_at IS NOT NULL AND r.next_at <= ?1 ORDER BY r.next_at LIMIT ${REPEATS_PER_RUN}`,
  )
    .bind(nowS + REPEAT_LEAD_S)
    .all<Row>();
  const out = { made: 0, ended: 0 };
  const titles = new Map<string, string[]>();
  const save = (r: Row, next: number | null, extra = "") =>
    // the guard on `made` and `next_at` keeps a stop or an edit made meanwhile (it changes next_at) from being undone
    env.DB.prepare(
      `UPDATE repeats SET ${extra}next_at = ?1, updated_at = ?2 WHERE workspace_id = ?3 AND item_key = ?4 AND made = ?5 AND next_at = ?6`,
    ).bind(next, nowS, r.workspace_id, r.item_key, r.made, r.next_at);
  const after = (r: Row, afterS: number, made: number) => {
    const next = nextRepeat(r.anchor_at, r.every_days, r.tz, afterS);
    return (r.times !== null && made >= r.times) || (r.until_at !== null && next > r.until_at) ? null : next;
  };

  for (const r of results) {
    if (!r.i_key || !r.media) {
      await save(r, null).run(); // the source is gone
      out.ended++;
      continue;
    }
    if (r.times !== null && r.made >= r.times) {
      await save(r, null).run(); // the rule was saved while its last copy was being made
      out.ended++;
      continue;
    }
    if (r.next_at <= nowS) {
      // upkeep was off past its time: skip it, don't make a late copy
      const next = after(r, nowS, r.made);
      await save(r, next).run();
      if (next === null) out.ended++;
      continue;
    }
    const n = r.made + 1;
    const media = JSON.parse(r.media) as unknown[];
    const trial = r.format === "video" ? trialModeOf(JSON.parse(r.options ?? "{}").trial) : null;
    const title = `${r.name} (repeat ${n})`;
    const payload = {
      title,
      folder: r.folder.split("/").pop() ?? r.folder,
      name: `${r.name.slice(0, 80 - `-r${n}`.length)}-r${n}`, // a name is 80 characters at most
      caption: r.caption,
      comment: r.comment,
      comment2: r.comment2,
      alt: r.alt,
      media,
      // a Reel meant for non-followers first must not come back as a regular one by the account's default
      ...(trial ? { options: { trial } } : {}),
      // the instant: the draft list turns it into the date and time on the reader's clock
      due_at: r.next_at,
      repeat_of: r.item_key,
      note: REPOST_NOTE,
    };
    const next = after(r, r.next_at, n);
    const kind = r.format === "video" ? "reel" : media.length > 1 ? "carousel" : "photo";
    const id = `d_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    // the draft is made only while the rule is still as read (not stopped or edited since), in the update's transaction
    const [made] = await env.DB.batch<{ id: string }>([
      env.DB.prepare(
        `INSERT INTO drafts (id, kind, account, payload, source, created_by, user_id, status, created_at, updated_at, workspace_id, repeat_of)
         SELECT ?1, ?2, ?3, ?4, 'pwa', 'owner', ?5, 'draft', ?6, ?6, ?7, ?8
          WHERE EXISTS (SELECT 1 FROM repeats WHERE workspace_id = ?7 AND item_key = ?8 AND made = ?9 AND next_at = ?10)
         RETURNING id`,
      ).bind(
        id,
        kind,
        r.account,
        JSON.stringify(payload),
        r.created_by,
        nowS,
        r.workspace_id,
        r.item_key,
        r.made,
        r.next_at,
      ),
      save(r, next, "made = made + 1, "),
    ]);
    if (!made.results.length) continue;
    out.made++;
    if (next === null) out.ended++;
    titles.set(r.workspace_id, [...(titles.get(r.workspace_id) ?? []), title]);
  }
  const note = notifier(env, noteFetch(deps), nowS);
  for (const [ws, names] of titles) await note.send(repeatDrafts(names), ws);
  return out;
}
