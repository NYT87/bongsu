// A YouTube channel's uploads, newest first, kept in settings: `yt_uploads:<account>` is the list every page reads,
// `yt_more:<account>` where to go on reading what is older. The hourly refresh reads only the 50 latest and puts them
// in front of the rest, so it costs the same however long the list gets; older pages are read when someone needs them
// (extendUploads: the calendar, the Videos page, the sampler).
import { type Account, connectionSecret } from "./accounts";
import { type Upload, YouTube, YouTubeRefused } from "./clients/youtube";
import type { Env } from "./env";

/** How long a channel's cached uploads list stays fresh. */
export const YT_TTL_S = 3600;
/** How long an older video's details stay as read: past it, the calendar reads the ones it shows again. */
const OLD_TTL_S = 86400;
// shortcut: one settings row per channel; a channel with more videos than this needs them in a table of their own
const UPLOADS_MAX = 2000;
/** Videos a page of YouTube's list has. */
export const PAGE = 50;

/** An upload as stored, with when its details were read (unix seconds; absent in lists from before this was kept). */
type Stored = Upload & { read?: number };
/** Where the list goes on: the page after `after`, its last video. `next`: "" from the top, null when nothing is
 *  older. A list whose last video isn't `after` was written by someone else meanwhile: it goes on from the top.
 *  `total`: how many videos YouTube counts on the channel, as of the list's latest page; `sought`: the total the
 *  videos it left out were last looked for at. */
interface More {
  list: string | null;
  next: string | null;
  after: string | null;
  total: number | null;
  sought?: number | null;
}

const UPSERT =
  "INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value";
const listKey = (id: string) => `yt_uploads:${id}`;
const moreKey = (id: string) => `yt_more:${id}`;

/** A place saved before the total was kept goes on from the top, once: the list may lack videos YouTube left out. */
const checked = (more: More): More => (more.total === undefined ? { ...more, next: "", total: null } : more);

/** A channel's list as last read, without asking YouTube. */
export async function stored(env: Env, id: string) {
  const r = await env.DB.prepare("SELECT key, value, updated_at FROM settings WHERE key IN (?1, ?2)")
    .bind(listKey(id), moreKey(id))
    .all<{ key: string; value: string; updated_at: number }>();
  const row = r.results.find((x) => x.key === listKey(id));
  const more = r.results.find((x) => x.key === moreKey(id));
  return {
    items: row ? (JSON.parse(row.value) as Stored[]) : [],
    at: row?.updated_at ?? null,
    more: more ? checked(JSON.parse(more.value) as More) : null,
  };
}

const client = async (env: Env, fetcher: typeof fetch, channel: Account) => {
  const oauth = await connectionSecret(env, channel.connection);
  if (!oauth) throw new Error("no working connection");
  return new YouTube(oauth, fetcher);
};

/** The stored videos that come after the latest page: those past the last one both have. One before it that the page
 *  doesn't have was deleted. Null when they share none (50 uploads since the last read): what lies between is unknown. */
export function olderThan<T extends { id: string }>(latest: T[], old: T[]): T[] | null {
  const ids = new Set(latest.map((u) => u.id));
  const last = old.findLastIndex((u) => ids.has(u.id));
  return last < 0 ? null : old.slice(last + 1);
}

/** Whether the list goes back to `since` (unix seconds): its last videos are all older. Several, not one: a scheduled
 *  video is dated by its release, so the order isn't strictly by date. */
export function reaches(items: Upload[], since: number): boolean {
  const tail = items.filter((u) => u.when).slice(-10);
  return tail.length > 0 && tail.every((u) => Date.parse(u.when as string) / 1000 < since);
}

/** A page token is a position in YouTube's list: once the list got shorter it points past a video nobody read, so the
 *  next read starts from the top again, past the videos it knows.
 *  shortcut: a deleted old video nobody looked at goes unnoticed, so its neighbour can be missed; count the playlist's
 *  items (pageInfo.totalResults) if that ever matters. */
const placeAfter = (more: More, before: number, after: number): More =>
  more.next && after < before ? { ...more, next: "" } : more;

/** Whether YouTube has videos older than the stored list. */
const goesOn = (items: Stored[], more: More | null) =>
  items.length < UPLOADS_MAX && (more ? more.next !== null : items.length >= PAGE);

/** How many videos YouTube left out of its pages: on some channels one page repeats videos of another and lacks as
 *  many. Known once the list is read to the end; reading it again gives the same answer. */
const leftOut = (items: Stored[], more: More | null) =>
  more?.next === null && more.total !== null ? Math.max(0, more.total - items.length) : 0;

/** The channel's lists of its videos and of its Shorts, beside its uploads `UU…`: YouTube answers them whole where the
 *  uploads list leaves videos out. Not documented; a channel without Shorts or videos has no such list (404). Lives
 *  (`UULV…`) aren't looked for. */
const kindLists = (uploads: string) => ["UULF", "UUSH"].map((p) => p + uploads.slice(2));

/** Puts videos in a list, newest first, each before the first older one; one older than them all at the end only
 *  when the list is read to the end, else the videos between would look read. */
function insertByDate(items: Stored[], uploads: Upload[], whole: boolean, now: number) {
  for (const u of uploads) {
    if (!u.when || items.some((x) => x.id === u.id)) continue;
    const at = Date.parse(u.when);
    const i = items.findIndex((x) => x.when && Date.parse(x.when) < at);
    if (i >= 0) items.splice(i, 0, { ...u, read: now });
    else if (whole) items.push({ ...u, read: now });
  }
}

/** What a page says about them. */
export const missingNote = (n: number) =>
  n === 1
    ? "1 older video is missing: YouTube left it out of its list"
    : `${n} older videos are missing: YouTube left them out of its list`;

/** A channel's uploads: the stored list while it's fresh (an hour) unless `refresh`; else with its latest page read. */
export async function channelUploads(
  env: Env,
  fetcher: typeof fetch,
  channel: Account,
  refresh = false,
  now = Math.floor(Date.now() / 1000),
): Promise<Upload[]> {
  const old = await stored(env, channel.id);
  if (!refresh && old.at !== null && now - old.at < YT_TTL_S) return old.items;
  const yt = await client(env, fetcher, channel);
  const page = await yt.uploadIds();
  const latest: Stored[] = (await yt.uploadDetails(page.ids)).map((u) => ({ ...u, read: now }));
  // the first page is all there is, or the rest of the list still follows it
  const rest = page.next === null ? [] : (olderThan(latest, old.items) ?? []);
  const items = [...latest, ...rest];
  const more: More =
    rest.length && old.more
      ? { ...placeAfter(old.more, old.items.length, items.length), total: page.total }
      : { list: page.list, next: page.next, after: items.at(-1)?.id ?? null, total: page.total };
  await env.DB.batch([
    env.DB.prepare(`${UPSERT}, updated_at = excluded.updated_at`).bind(listKey(channel.id), JSON.stringify(items), now),
    env.DB.prepare(`${UPSERT}, updated_at = excluded.updated_at`).bind(moreKey(channel.id), JSON.stringify(more), now),
  ]);
  return items;
}

/**
 * Reads older uploads into the stored list: until it goes back to `since`, or with no `since`, all of them; at most
 * `pages` pages with something new. Two calls each, or one for a page already known, at most `calls` in all (plus the
 * token and, once, the channel). What was read is kept when a page fails. `older`: YouTube has more;
 * `missing`: how many videos it left out of its answers.
 */
export async function extendUploads(
  env: Env,
  fetcher: typeof fetch,
  channel: Account,
  o: { since?: number; pages: number; calls?: number },
  now = Math.floor(Date.now() / 1000),
): Promise<{ items: Upload[]; older: boolean; missing: number }> {
  const { items, more: saved } = await stored(env, channel.id);
  const wanted = () => goesOn(items, more) && (o.since === undefined || !reaches(items, o.since));
  const more: More = saved ?? {
    list: null,
    next: items.length < PAGE ? null : "",
    after: items.at(-1)?.id ?? null,
    total: null,
  };
  const answer = () => ({ items, older: goesOn(items, more), missing: leftOut(items, more) });
  // once for each total YouTube gives: a new upload changes it, so looking again isn't every hour
  const seek = () => more.next === null && !!more.list && leftOut(items, more) > 0 && more.sought !== more.total;
  if (more.next && more.after !== items.at(-1)?.id) more.next = "";
  if (!wanted() && !seek()) return answer();
  const yt = await client(env, fetcher, channel);
  const known = new Set(items.map((u) => u.id));
  const save = () => {
    more.after = items.at(-1)?.id ?? null;
    return env.DB.batch([
      // the list's age stays its latest page's
      env.DB.prepare(UPSERT).bind(listKey(channel.id), JSON.stringify(items), 0),
      env.DB.prepare(`${UPSERT}, updated_at = excluded.updated_at`).bind(
        moreKey(channel.id),
        JSON.stringify(more),
        now,
      ),
    ]);
  };
  try {
    let pages = o.pages;
    let calls = o.calls ?? 2 * o.pages;
    while (pages > 0 && calls >= 2 && wanted()) {
      const page = await yt.uploadIds(more.list, more.next);
      const fresh = page.ids.filter((id) => !known.has(id));
      calls -= fresh.length ? 2 : 1;
      if (fresh.length) pages--;
      for (const u of fresh.length ? await yt.uploadDetails(fresh) : []) {
        known.add(u.id);
        items.push({ ...u, read: now });
      }
      more.list = page.list;
      more.next = page.next;
      // the latest page's count stands: a video uploaded since isn't in the list yet
      more.total ??= page.total;
    }
    if (seek() && more.list) {
      const lost: string[] = [];
      let whole = true;
      for (const of of kindLists(more.list)) {
        let token: string | null = null;
        do {
          if (calls < 1) whole = false;
          if (!whole) break;
          calls--;
          const page: Awaited<ReturnType<YouTube["uploadIds"]>> | null = await yt.uploadIds(of, token).catch((e) => {
            if (e instanceof YouTubeRefused && e.status === 404) return null;
            throw e;
          });
          for (const id of page?.ids ?? []) if (!known.has(id) && !lost.includes(id)) lost.push(id);
          token = page?.next ?? null;
        } while (token);
      }
      for (let i = 0; i < lost.length; i += PAGE) {
        if (calls-- < 1) whole = false;
        if (!whole) break;
        insertByDate(items, await yt.uploadDetails(lost.slice(i, i + PAGE)), true, now);
      }
      if (whole) more.sought = more.total;
    }
  } catch (e) {
    // a page token YouTube no longer takes: the next read starts from the top, past the videos it knows
    if (e instanceof YouTubeRefused && (e.status === 400 || e.status === 404)) more.next = "";
    await save();
    throw e;
  }
  await save();
  return answer();
}

/** Reads again the details of the listed videos last read over a day ago (100 at most): a new title, or a video
 *  deleted since, which leaves the list. */
export async function recheckUploads(
  env: Env,
  fetcher: typeof fetch,
  channel: Account,
  ids: Set<string>,
  now = Math.floor(Date.now() / 1000),
): Promise<Upload[]> {
  const { items, more } = await stored(env, channel.id);
  const old = items.filter((u) => ids.has(u.id) && now - (u.read ?? 0) > OLD_TTL_S).slice(0, 2 * PAGE);
  if (!old.length) return items;
  const yt = await client(env, fetcher, channel);
  const asked = new Set(old.map((u) => u.id));
  const got = new Map<string, Upload>();
  for (let i = 0; i < old.length; i += PAGE)
    for (const u of await yt.uploadDetails(old.slice(i, i + PAGE).map((x) => x.id))) got.set(u.id, u);
  const next = items.flatMap((u): Stored[] => {
    if (!asked.has(u.id)) return [u];
    const v = got.get(u.id);
    return v ? [{ ...v, read: now }] : [];
  });
  const writes = [env.DB.prepare(UPSERT).bind(listKey(channel.id), JSON.stringify(next), 0)];
  if (more)
    writes.push(
      env.DB.prepare(UPSERT).bind(
        moreKey(channel.id),
        // a last video that went takes the place with it: both name the one before
        JSON.stringify({
          ...placeAfter(more, items.length, next.length),
          after: next.at(-1)?.id ?? null,
          total: more.total === null ? null : more.total - (items.length - next.length),
        }),
        now,
      ),
    );
  await env.DB.batch(writes);
  return next;
}

/**
 * The channel, of these ones, each video is on: for ids their stored lists lack (not read that far yet, or left out by
 * YouTube). Asked by id, 50 a call, with the first channel that answers; a video of any other channel isn't in the
 * answer. Each one found joins its channel's list.
 */
export async function findUploads(
  env: Env,
  fetcher: typeof fetch,
  channels: Account[],
  ids: string[],
  now = Math.floor(Date.now() / 1000),
): Promise<Map<string, Account>> {
  const found = new Map<string, Account>();
  for (const asker of channels) {
    const got: { channelId: string; upload: Upload }[] = [];
    try {
      const yt = await client(env, fetcher, asker);
      for (let i = 0; i < ids.length; i += PAGE) got.push(...(await yt.videosById(ids.slice(i, i + PAGE))));
    } catch {
      continue; // a channel that can't be read doesn't hide the others
    }
    for (const ch of channels) {
      const its = got.filter((v) => v.channelId === ch.externalId && !found.has(v.upload.id)).map((v) => v.upload);
      for (const u of its) found.set(u.id, ch);
      if (its.length) await addUploads(env, ch, its, now);
    }
    break;
  }
  return found;
}

/** Puts videos in a channel's stored list by date. */
async function addUploads(env: Env, channel: Account, uploads: Upload[], now: number) {
  const { items, more } = await stored(env, channel.id);
  const before = items.length;
  insertByDate(items, uploads, more?.next === null, now);
  if (items.length === before) return;
  const writes = [env.DB.prepare(UPSERT).bind(listKey(channel.id), JSON.stringify(items), 0)];
  if (more)
    writes.push(
      env.DB.prepare(UPSERT).bind(
        moreKey(channel.id),
        JSON.stringify({ ...more, after: items.at(-1)?.id ?? null }),
        now,
      ),
    );
  await env.DB.batch(writes);
}

/** Whether the Videos page can load older videos of this channel, and how many YouTube left out. */
export async function uploadsState(env: Env, channel: Account): Promise<{ older: boolean; missing: number }> {
  const { items, more } = await stored(env, channel.id);
  return { older: goesOn(items, more), missing: leftOut(items, more) };
}
