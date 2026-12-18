// Repeat a published post on a cycle (#247). The upkeep step makes each copy as a plain draft a few days ahead; the
// owner schedules and approves it like any draft, so nothing here publishes or approves.
import { noteFetch, type StepDeps } from "./budget";
import type { Env } from "./env";
import { shiftDate, zoneClock, zoneDate, zoneToUnix } from "./formats/time";
import { notifier } from "./notify";
import { repeatDrafts } from "./texts/notifications";

/** A copy appears as a draft this long before its due time. */
export const REPEAT_LEAD_S = 3 * 86400;
export const REPEATS_PER_RUN = 20;

/** The first due time after `afterS` on a cycle of `everyDays` from `fromS`, at the same local time in `tz` (so a
 *  daylight-saving change doesn't move it). */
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
  account: string;
}

const REPOST_NOTE = "Instagram may show an exact repost to fewer people: change the caption.";

export async function makeRepeats(env: Env, deps: StepDeps): Promise<{ made: number; ended: number }> {
  const nowS = Math.floor(deps.now.getTime() / 1000);
  const { results } = await env.DB.prepare(
    `SELECT r.workspace_id, r.item_key, r.every_days, r.tz, r.until_at, r.times, r.made, r.next_at, r.created_by,
            i.item_key AS i_key, i.folder, i.name, i.caption, i.comment, i.comment2, i.alt, i.media, i.format, i.account
       FROM repeats r JOIN workspaces w ON w.id = r.workspace_id AND w.archived_at IS NULL
       LEFT JOIN plan_items i ON i.workspace_id = r.workspace_id AND i.item_key = r.item_key
      WHERE r.next_at IS NOT NULL AND r.next_at <= ?1 ORDER BY r.next_at LIMIT ${REPEATS_PER_RUN}`,
  )
    .bind(nowS + REPEAT_LEAD_S)
    .all<Row>();
  const out = { made: 0, ended: 0 };
  const titles = new Map<string, string[]>();
  const save = (r: Row, next: number | null, extra = "") =>
    env.DB.prepare(
      `UPDATE repeats SET ${extra}next_at = ?1, updated_at = ?2 WHERE workspace_id = ?3 AND item_key = ?4 AND made = ?5`,
    ).bind(next, nowS, r.workspace_id, r.item_key, r.made);
  const after = (r: Row, from: number, afterS: number, made: number) => {
    const next = nextRepeat(from, r.every_days, r.tz, afterS);
    return (r.times !== null && made >= r.times) || (r.until_at !== null && next > r.until_at) ? null : next;
  };

  for (const r of results) {
    if (!r.i_key || !r.media) {
      await save(r, null).run(); // the source is gone
      out.ended++;
      continue;
    }
    if (r.next_at <= nowS) {
      // upkeep was off past its time: skip it, don't make a late copy
      const next = after(r, r.next_at, nowS, r.made);
      await save(r, next).run();
      if (next === null) out.ended++;
      continue;
    }
    const n = r.made + 1;
    const media = JSON.parse(r.media) as unknown[];
    const at = new Date(r.next_at * 1000);
    const title = `${r.name} (repeat ${n})`;
    const payload = {
      title,
      folder: r.folder.split("/").pop() ?? r.folder,
      name: `${r.name}-r${n}`,
      caption: r.caption,
      comment: r.comment,
      comment2: r.comment2,
      alt: r.alt,
      media,
      // shortcut: on the rule's zone; a member in another zone sees the form read it on theirs, when it matters store `at`
      date: zoneDate(at, r.tz),
      time: zoneClock(at, r.tz),
      repeat_of: r.item_key,
      note: REPOST_NOTE,
    };
    const next = after(r, r.next_at, r.next_at, n);
    const kind = r.format === "video" ? "reel" : media.length > 1 ? "carousel" : "photo";
    const id = `d_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    // the guard on `made` and the upkeep lock keep a copy from being made twice
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO drafts (id, kind, account, payload, source, created_by, user_id, status, created_at, updated_at, workspace_id) VALUES (?1, ?2, ?3, ?4, 'pwa', 'owner', ?5, 'draft', ?6, ?6, ?7)",
      ).bind(id, kind, r.account, JSON.stringify(payload), r.created_by, nowS, r.workspace_id),
      save(r, next, "made = made + 1, "),
    ]);
    out.made++;
    if (next === null) out.ended++;
    titles.set(r.workspace_id, [...(titles.get(r.workspace_id) ?? []), title]);
  }
  const note = notifier(env, noteFetch(deps), nowS);
  for (const [ws, names] of titles) await note.send(repeatDrafts(names), ws);
  return out;
}
