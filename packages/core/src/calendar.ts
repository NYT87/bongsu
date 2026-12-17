// The app's calendar: Instagram plan items and what was posted, from the database, plus the YouTube accounts' uploads
// (published or scheduled), read with each account's connection and cached for an hour.
import { type Account, listAccounts, youtubeAccounts } from "./accounts";
import type { Upload } from "./clients/youtube";
import { approvalState, latestApprovals } from "./data";
import type { Env } from "./env";
import { shiftDate, utcIso, zoneDate, zoneStamp, zoneToUnix } from "./formats/time";
import { platform } from "./platforms/index";
import { type Format, formatLabel } from "./platforms/types";
import { channelUploads, extendUploads, missingNote, PAGE, reaches, recheckUploads } from "./uploads";
import { bongsuVideos } from "./youtube-videos";

export interface CalEvent {
  date: string; // YYYY-MM-DD in the viewer's zone
  time: string | null; // HH:MM in the viewer's zone
  at: string; // the instant, ISO 8601 UTC
  /** The account's platform and the post's format (null: decided by its media); `label` is what the platform calls
   *  it ("Reel", "Short"…). */
  platform: string;
  format: Format | null;
  label: string;
  title: string;
  status: string; // posted | approved | not approved | re-approve | hold | public | scheduled | private
  key?: string; // plan item (opens in the app)
  url?: string; // permalink / YouTube link
  /** The account's id (Instagram: the username). */
  account?: string;
  /** The account's display name (YouTube events). */
  account_name?: string;
  posted_at?: string; // "YYYY-MM-DD HH:MM" in the viewer's zone
}

/** Pages of older uploads one request reads, all channels together: two calls each, of the 50 a Worker's request has. */
const OLDER_PAGES = 12;

/** The channel and upload for a video id in a workspace: cached lists first, one refresh of each channel only when
 *  none has it (a video uploaded since the cache was read). */
export async function findUpload(
  env: Env,
  fetcher: typeof fetch,
  workspaceId: string,
  videoId: string,
): Promise<{ account: Account; upload: Upload } | null> {
  const channels = await youtubeAccounts(env.DB, workspaceId);
  for (const refresh of [false, true]) {
    for (const account of channels) {
      try {
        const upload = (await channelUploads(env, fetcher, account, refresh)).find((u) => u.id === videoId);
        if (upload) return { account, upload };
      } catch {
        // a channel that can't be read doesn't hide the others
      }
    }
  }
  return null;
}

const zoned = (unix: number, tz: string) => {
  const s = zoneStamp(unix, tz);
  return { date: s.slice(0, 10), time: s.slice(11, 16), at: utcIso(unix) };
};

/** A workspace's events between two dates (inclusive) on the viewer's clock, `ws.tz`. `older`: read the channels'
 *  uploads back to `from` when the stored list doesn't go that far (a page someone opened, not the scheduler's runs). */
export async function calendar(
  env: Env,
  fetcher: typeof fetch,
  ws: { id: string; tz: string },
  from: string,
  to: string,
  o: { refresh?: boolean; older?: boolean } = {},
): Promise<{ events: CalEvent[]; warnings: string[] }> {
  const tz = ws.tz;
  const events: CalEvent[] = [];
  const warnings: string[] = [];
  const start = zoneToUnix(from, "00:00", tz) ?? 0;
  const end = (zoneToUnix(shiftDate(to, 1), "00:00", tz) ?? 0) - 1;
  const plan = await env.DB.prepare(
    `SELECT p.*, x.permalink, x.published_at AS posted_unix FROM plan_items p LEFT JOIN posted x ON x.item_key = p.item_key AND x.workspace_id = p.workspace_id
     WHERE p.workspace_id = ?3 AND ((p.due_at BETWEEN ?1 AND ?2) OR (x.published_at BETWEEN ?1 AND ?2))`,
  )
    .bind(start, end, ws.id)
    .all<{
      item_key: string;
      account: string;
      name: string;
      folder: string;
      due_at: number | null;
      hold: number;
      permalink: string | null;
      posted_unix: number | null;
      title: string | null;
      format: string | null;
    }>();
  const approvals = await latestApprovals(
    env.DB,
    ws.id,
    plan.results.map((p) => p.item_key),
  );
  const platformOf = new Map(
    (await listAccounts(env.DB, { workspaceId: ws.id, all: true })).map((a) => [a.id, a.platform]),
  );
  for (const p of plan.results) {
    const at = p.posted_unix ?? p.due_at;
    if (at === null) continue;
    let status: string;
    if (p.posted_unix !== null) status = "posted";
    else if (p.hold) status = "hold";
    else status = approvalState(approvals.get(p.item_key), p.due_at);
    const posted = p.posted_unix !== null ? zoneStamp(p.posted_unix, tz) : undefined;
    events.push({
      ...zoned(at, tz),
      platform: platformOf.get(p.account) ?? "unknown",
      format: (p.format as Format | null) ?? null,
      label: formatLabel(platform(platformOf.get(p.account) ?? ""), (p.format as Format | null) ?? null),
      title: p.title || (p.name.split("/").pop() ?? p.name),
      status,
      key: p.item_key,
      url: p.permalink ?? undefined,
      account: p.account,
      posted_at: posted,
    });
  }
  const channels = await youtubeAccounts(env.DB, ws.id);
  // a video Bongsu uploaded is its plan item's event above, not a second one
  const mine = await bongsuVideos(
    env.DB,
    channels.map((ch) => ch.id),
    ws.id,
  );
  for (const ch of channels) {
    const name = ch.displayName ?? ch.handle;
    try {
      let uploads = await channelUploads(env, fetcher, ch, o.refresh);
      if (o.older) {
        try {
          const pages = Math.max(1, Math.floor(OLDER_PAGES / channels.length));
          const r = await extendUploads(env, fetcher, ch, { since: start, pages });
          uploads = r.items;
          const back = r.items.findLast((u) => u.when)?.when;
          if (r.older && back && !reaches(r.items, start))
            warnings.push(
              `YouTube ${name}: read back to ${zoned(Math.floor(Date.parse(back) / 1000), tz).date} so far. Check YouTube again to go further.`,
            );
          // the latest page has them all: a month it covers lacks none
          if (r.missing && !reaches(r.items.slice(0, PAGE), start))
            warnings.push(`YouTube ${name}: ${missingNote(r.missing)}`);
          const shown = uploads.filter(
            (u) => u.when && Date.parse(u.when) >= start * 1000 && Date.parse(u.when) <= end * 1000,
          );
          uploads = await recheckUploads(env, fetcher, ch, new Set(shown.map((u) => u.id)));
        } catch (e) {
          // the stored videos still show
          warnings.push(`YouTube ${name}: older videos weren't read: ${(e as Error).message}`);
        }
      }
      for (const u of uploads) {
        if (!u.when || mine.has(u.id)) continue;
        const z = zoned(Math.floor(Date.parse(u.when) / 1000), tz);
        if (z.date < from || z.date > to) continue;
        events.push({
          ...z,
          platform: "youtube",
          format: "video",
          label: u.short ? "Short" : "Video",
          account: ch.id,
          account_name: name,
          title: `${u.short ? "Short · " : ""}${u.title}`,
          status: u.privacy === "public" ? "public" : u.privacy === "private" ? "scheduled" : u.privacy,
          url: `https://youtu.be/${u.id}`,
        });
      }
    } catch (e) {
      warnings.push(`YouTube ${name}: ${(e as Error).message}`);
    }
  }
  events.sort((a, b) => a.at.localeCompare(b.at));
  return { events, warnings };
}

export const today = (tz: string) => zoneDate(new Date(), tz);
