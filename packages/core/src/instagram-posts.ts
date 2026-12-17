// An Instagram account's own posts, published by Bongsu or not, for the calendar: read from Instagram a UTC month at
// a time when someone opens it, and kept in settings (`ig_posts:<account>:<YYYY-MM>`). Stories aren't in Instagram's list.
import type { Account } from "./accounts";
import type { Env } from "./env";
import { cutGraphemes } from "./formats/graphemes";
import type { Format } from "./platforms/types";
import { type IgMedia, instagramFor } from "./providers/instagram";

/** How long the current month stays as read, and an older one (a post deleted, a caption edited since). */
const TTL_S = 3600;
const OLD_TTL_S = 86400;
const TITLE_MAX = 120;

export interface IgPost {
  id: string;
  /** When it was published, unix seconds. */
  at: number;
  format: Format;
  /** The caption's first line; "" when there is none or Instagram doesn't give it. */
  title: string;
  url: string | null;
}

/** The part of a link that names the post: the same post's link may say /p/ or /reel/. */
export const shortcode = (url: string | null | undefined): string | null =>
  /instagram\.com\/(?:[^/]+\/)?(?:p|reel|tv)\/([^/?#]+)/.exec(url ?? "")?.[1] ?? null;

function toPost(m: IgMedia): IgPost | null {
  const at = Math.floor(Date.parse(m.timestamp ?? "") / 1000);
  if (!m.id || Number.isNaN(at)) return null;
  return {
    id: m.id,
    at,
    format: m.media_type === "CAROUSEL_ALBUM" ? "carousel" : m.media_type === "IMAGE" ? "image" : "video",
    title: cutGraphemes(
      (m.caption ?? "")
        .split("\n")
        .map((l) => l.trim())
        .find(Boolean) ?? "",
      TITLE_MAX,
    ),
    url: m.permalink ?? null,
  };
}

const monthOf = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 7);
/** The first second of a UTC month, `by` months later. */
const monthStart = (month: string, by = 0) =>
  Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1) / 1000;

/**
 * An account's posts published in [from, to] (unix seconds), newest first. `reads` is how many months the request may
 * still read from Instagram, all accounts together. A month that can't be read shows as it was last read, with the
 * reason in `error`. An account that isn't connected has only what was read before.
 */
export async function instagramPosts(
  env: Env,
  fetcher: typeof fetch,
  account: Account,
  from: number,
  to: number,
  o: { refresh?: boolean; reads: { left: number } },
  now = Math.floor(Date.now() / 1000),
): Promise<{ posts: IgPost[]; error: string | null }> {
  const posts: IgPost[] = [];
  let error: string | null = null;
  const last = monthOf(Math.min(to, now));
  for (let month = monthOf(from); month <= last; month = monthOf(monthStart(month, 1))) {
    const key = `ig_posts:${account.id}:${month}`;
    const row = await env.DB.prepare("SELECT value, updated_at FROM settings WHERE key = ?1")
      .bind(key)
      .first<{ value: string; updated_at: number }>();
    let items = row ? (JSON.parse(row.value) as IgPost[]) : [];
    const [start, end] = [monthStart(month), monthStart(month, 1)];
    // a month read before it ended is the current one's age until it's read again
    const ttl = row && row.updated_at >= end ? OLD_TTL_S : TTL_S;
    if (o.refresh || !row || now - row.updated_at >= ttl) {
      try {
        const ig = await instagramFor(env, fetcher, account);
        if (ig) {
          if (o.reads.left <= 0) throw new Error("not read yet: open this page again");
          o.reads.left--;
          const read = await ig.posts(start - 1, end);
          items = read.flatMap((m) => toPost(m) ?? []).filter((p) => p.at >= start && p.at < end);
          await env.DB.prepare(
            "INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
          )
            .bind(key, JSON.stringify(items), now)
            .run();
        }
      } catch (e) {
        error = (e as Error).message;
      }
    }
    posts.push(...items.filter((p) => p.at >= from && p.at <= to));
  }
  return { posts: posts.sort((a, b) => b.at - a.at), error };
}

/** The media ids and link codes of what Bongsu itself published in a workspace around [from, to], Trial Reel copies
 *  included: the calendar shows those as their plan item. */
export async function bongsuPosts(env: Env, workspaceId: string, from: number, to: number): Promise<Set<string>> {
  const rows = await env.DB.prepare(
    `SELECT x.media_id, x.permalink FROM posted x JOIN plan_items p ON p.item_key = x.item_key AND p.workspace_id = x.workspace_id
       WHERE x.workspace_id = ?1 AND x.published_at BETWEEN ?2 AND ?3
     UNION ALL
     SELECT media_id, permalink FROM trial_posts WHERE workspace_id = ?1 AND published_at BETWEEN ?2 AND ?3
     UNION ALL
     SELECT media_id, permalink FROM jobs WHERE workspace_id = ?1 AND media_id IS NOT NULL AND due_at BETWEEN ?2 AND ?3`,
  )
    // a job that just published isn't in `posted` until its comments are out, and may be some time past due
    .bind(workspaceId, from - 7 * 86400, to + 86400)
    .all<{ media_id: string | null; permalink: string | null }>();
  return new Set(rows.results.flatMap((r) => [r.media_id, shortcode(r.permalink)].filter((x) => x !== null)));
}
