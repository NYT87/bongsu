// Follow-up drafts: an account's rule (settings.followUp) proposes a draft when a post's collected stats cross a
// threshold within some hours of publishing. It reads only the samples the metrics step already stored, so it makes no
// provider calls, and it only writes drafts, unapproved Shorts comments and a marker per post: the owner still
// schedules and approves whatever it proposes (nothing here touches approvals, the plan or the jobs).
import { type Account, listAccounts } from "./accounts";
import { noteFetch, type StepDeps } from "./budget";
import { METRICS_STOP_S } from "./constants";
import { approvalRef, lastSeg, latestApprovalsFor } from "./data";
import type { DbStatement } from "./db";
import type { Env } from "./env";
import { settingsLike } from "./metrics";
import { notifier } from "./notify";
import { platform } from "./platforms/index";
import { followUps } from "./texts/notifications";

/** post_metrics columns: the SQL takes the column only from this list. */
export const FOLLOW_UP_METRICS = ["views", "likes", "shares", "follows"] as const;
export type FollowUpMetric = (typeof FOLLOW_UP_METRICS)[number];

export interface FollowUpRule {
  metric: FollowUpMetric;
  threshold: number;
  withinHours: number;
  action: "repost" | "comment";
  /** The account a repost is drafted for. */
  to?: string;
  /** The comment's text (YouTube). */
  text?: string;
  /** When the rule was saved: only posts published after it count. */
  since: number;
}

export const FOLLOW_UP_MARK = "followup:";
const markOf = (ws: string, key: string) => `${FOLLOW_UP_MARK}${ws}:${key}`;

const int = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** The account's rule, or null: unset, off, or anything not well typed and in range (a stray value never fires). */
export function followUpRule(a: Pick<Account, "settings">): FollowUpRule | null {
  const o = a.settings.followUp;
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const r = o as Record<string, unknown>;
  if (!FOLLOW_UP_METRICS.includes(r.metric as FollowUpMetric)) return null;
  if (!int(r.threshold, 1, 1e9) || !int(r.withinHours, 1, 168) || !int(r.since, 0, Number.MAX_SAFE_INTEGER))
    return null;
  const base = {
    metric: r.metric as FollowUpMetric,
    threshold: r.threshold,
    withinHours: r.withinHours,
    since: r.since,
  };
  if (r.action === "repost" && typeof r.to === "string" && r.to) return { ...base, action: "repost", to: r.to };
  const text = typeof r.text === "string" ? r.text.trim() : "";
  if (r.action === "comment" && text && text.length <= 2000) return { ...base, action: "comment", text };
  return null;
}

/** What scheduleDraft takes as a project's name; a source folder that doesn't fit falls back to its default. */
const PROJECT = /^[A-Za-z0-9_.-]{1,80}$/;

/** Of the account's posts, those whose job went out as a video (a single-video folder post has no plan format). */
async function sentAsVideo(env: Env, ws: string, account: string, afterS: number): Promise<Set<string>> {
  // matched through `posted`: a job's own account is its connection's id, not the account's
  const { results } = await env.DB.prepare(
    `SELECT j.item_key, j.payload FROM jobs j JOIN posted x ON x.workspace_id = j.workspace_id AND x.item_key = j.item_key
      WHERE j.workspace_id = ?1 AND x.account = ?2 AND COALESCE(x.published_at, x.at) > ?3 AND j.kind != 'comment'`,
  )
    .bind(ws, account, afterS)
    .all<{ item_key: string; payload: unknown }>();
  const reel = (payload: unknown) => {
    try {
      const p = typeof payload === "string" ? JSON.parse(payload) : payload;
      return (p as { reel?: boolean } | null)?.reel === true;
    } catch {
      return false;
    }
  };
  return new Set(results.filter((j) => reel(j.payload)).map((j) => j.item_key));
}

/** Drafts proposed in one run: each costs database queries, which D1 caps per run. The rest come in the next runs. */
const PROPOSALS_PER_RUN = 5;

export const draftKind = (format: string | null, mediaCount: number): "reel" | "carousel" | "photo" =>
  format === "video" ? "reel" : mediaCount > 1 ? "carousel" : "photo";

interface Hit {
  item_key: string;
  media_id: string;
  best: number;
  title: string | null;
  name: string | null;
  folder: string | null;
  caption: string | null;
  format: string | null;
}

/** Proposes the drafts for the posts that crossed their account's rule since the last run. */
export async function proposeFollowUps(env: Env, deps: StepDeps): Promise<{ proposed: string[] }> {
  const nowS = Math.floor(deps.now.getTime() / 1000);
  const all = await listAccounts(env.DB, { working: true });
  const ruled = all.flatMap((a) => {
    const rule = followUpRule(a);
    return rule ? [{ a, rule }] : [];
  });
  const proposed: string[] = [];
  let failed: unknown;
  if (!ruled.length) return { proposed };
  // the query ignores posts older than this, so a pruned mark can't fire again
  await env.DB.prepare("DELETE FROM settings WHERE key LIKE ?1 AND updated_at < ?2")
    .bind(`${FOLLOW_UP_MARK}%`, nowS - METRICS_STOP_S)
    .run();
  const marks = await settingsLike(env, FOLLOW_UP_MARK);
  /** What each workspace's notification says: the lines and its target. */
  const told = new Map<string, { lines: string[]; target: string }>();
  const tell = (ws: string, line: string, target: string) => {
    const t = told.get(ws) ?? { lines: [], target };
    t.lines.push(line);
    if (target === "drafts") t.target = target;
    told.set(ws, t);
  };

  for (const { a, rule } of ruled) {
    const p = platform(a.platform);
    if (rule.action === "comment" && !p?.features.commentOnExisting) continue;
    const to = rule.action === "repost" ? all.find((x) => x.id === rule.to && x.workspaceId === a.workspaceId) : null;
    if (rule.action === "repost" && !platform(to?.platform ?? "")?.formats.length) continue;
    // the column is one of the whitelisted names, never input
    const hits = await env.DB.prepare(
      `SELECT x.item_key, x.media_id, MAX(m.${rule.metric}) AS best, p.format, p.caption, p.title, p.name, p.folder
         FROM posted x
         JOIN post_metrics m ON m.workspace_id = x.workspace_id AND m.item_key = x.item_key
         LEFT JOIN plan_items p ON p.workspace_id = x.workspace_id AND p.item_key = x.item_key
        WHERE x.workspace_id = ?1 AND x.account = ?2 AND x.media_id IS NOT NULL
          AND COALESCE(x.published_at, x.at) >= ?3 AND COALESCE(x.published_at, x.at) > ?4
          AND m.taken_at >= COALESCE(x.published_at, x.at) AND m.taken_at <= COALESCE(x.published_at, x.at) + ?5
          ${rule.action === "comment" ? "AND x.source = 'scheduler'" : ""}
        GROUP BY x.item_key, x.media_id, x.published_at, x.at, p.format, p.caption, p.title, p.name, p.folder
       HAVING MAX(m.${rule.metric}) >= ?6`,
    )
      .bind(a.workspaceId, a.id, rule.since, nowS - METRICS_STOP_S, rule.withinHours * 3600, rule.threshold)
      .all<Hit>();
    // marked posts are skipped before any lookup, so a spent mark costs no query on later runs
    const fresh = hits.results.filter(
      (h) => !marks.has(markOf(a.workspaceId, h.item_key).slice(FOLLOW_UP_MARK.length)),
    );
    const approvals =
      rule.action === "repost" && fresh.length
        ? await latestApprovalsFor(
            env.DB,
            fresh.map((h) => ({ workspaceId: a.workspaceId, key: h.item_key })),
          )
        : new Map<string, { media: { store: string }[] }>();
    const videos =
      rule.action === "repost" && fresh.some((h) => h.format == null)
        ? await sentAsVideo(env, a.workspaceId, a.id, nowS - METRICS_STOP_S)
        : new Set<string>();
    for (const h of fresh) {
      if (proposed.length >= PROPOSALS_PER_RUN) break;
      // a single-video post has no plan format: the job recorded that it went out as a video
      if (h.format == null && videos.has(h.item_key)) h.format = "video";
      // a draft scheduleDraft would always refuse isn't proposed: a photo or carousel for YouTube, or a YouTube video
      // with its subtitle and thumbnail files for a platform that takes the video alone (the owner can't remove files)
      if (to?.platform === "youtube" && h.format !== "video") continue;
      const approval = approvals.get(approvalRef(a.workspaceId, h.item_key));
      if (to && to.platform !== "youtube" && h.format === "video" && (approval?.media.length ?? 0) > 1) continue;
      const count = approval?.media.length ?? 0;
      // published by hand, without an approval: Bongsu has no files of it to repost
      if (to && !count) continue;
      // a repost the target would refuse at approval: no video there, no images, or more files than it takes
      const t = platform(to?.platform ?? "");
      if (to && h.format === "video" && !t?.formats.includes("video")) continue;
      if (
        to &&
        h.format !== "video" &&
        (!t?.formats.some((f) => f === "image" || f === "carousel") || count > (t?.limits.mediaMax ?? 0))
      )
        continue;
      const mark = markOf(a.workspaceId, h.item_key);
      // the proposal is written only while the post has no mark, and the mark with it in one transaction: two runs can't
      // both propose, and a run cut short leaves neither without the other
      const propose = async (st: DbStatement): Promise<boolean> => {
        const [made] = await env.DB.batch([
          st,
          env.DB.prepare(
            "INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO NOTHING",
          ).bind(mark, String(nowS), nowS),
        ]);
        return made.results.length > 0;
      };
      try {
        const title = h.title ?? h.item_key;
        if (rule.action === "comment") {
          const queued = await propose(
            env.DB.prepare(
              `INSERT INTO shorts_comments (video_id, channel, file, label, sort, text, created_at, workspace_id)
               SELECT ?1, ?2, '', ?3, (SELECT COALESCE(MAX(sort), 0) + 1 FROM shorts_comments WHERE workspace_id = ?5), ?4, ?6, ?5
                WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = ?7)
               ON CONFLICT (workspace_id, video_id) DO NOTHING RETURNING video_id`,
            ).bind(h.media_id, a.id, title, rule.text, a.workspaceId, nowS, mark),
          );
          // already listed (waiting or commented): nothing new to propose, the mark stays spent
          if (!queued) continue;
          tell(a.workspaceId, `${title} on @${a.handle}`, `comment:${h.media_id}`);
          proposed.push(h.item_key);
          continue;
        }
        let media = approval?.media ?? [];
        const note = [
          `${rule.metric} reached ${h.best} within ${rule.withinHours} h of ${title} on @${a.handle}: proposed by the account's follow-up rule`,
        ];
        // S3 and local stores give a moved file a new id (the cleanup moves it a day after posting): only Drive's refs
        // survive, so any other ref is left out rather than proposed and broken later
        if (media.some((m) => m.store !== "drive" && !m.store.startsWith("drive-"))) {
          media = [];
          note.push("its media is not in a Drive store and moves to _posted/: upload the files as a new draft");
        }
        const id = `d_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
        const drafted = await propose(
          env.DB.prepare(
            `INSERT INTO drafts (id, kind, account, payload, source, created_by, status, created_at, updated_at, workspace_id)
             SELECT ?1, ?2, ?3, ?4, 'api', 'follow-up', 'draft', ?5, ?5, ?6
              WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = ?7) RETURNING id`,
          ).bind(
            id,
            draftKind(h.format, media.length),
            rule.to,
            JSON.stringify({
              title,
              // scheduleDraft reads the project's bare name; the original's own key is taken, so the name is new
              folder: PROJECT.test(lastSeg(h.folder ?? "")) ? lastSeg(h.folder ?? "") : undefined,
              // the suffix is kept whole: the base is cut, so a long name still gets a key of its own
              name: `${lastSeg(h.name ?? "") || id}`.slice(0, 79 - (rule.to ?? "").length) + `.${rule.to}`,
              caption: h.caption,
              media,
              note: note.join(". "),
            }),
            nowS,
            a.workspaceId,
            mark,
          ),
        );
        if (!drafted) continue;
        tell(a.workspaceId, `${title} on @${a.handle}`, "drafts");
        proposed.push(h.item_key);
      } catch (e) {
        // nothing was written: a later run proposes it again; the others go on, and are told below
        failed ??= e;
      }
    }
  }

  const note = notifier(env, noteFetch(deps), nowS);
  for (const [ws, t] of told) await note.send(followUps(t.lines, t.target), ws);
  if (failed) throw failed; // the run is recorded as failed
  return { proposed };
}
