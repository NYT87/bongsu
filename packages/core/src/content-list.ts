// The dashboard's Content list (docs/superpowers/specs/2026-11-29-desktop-creator-view-design.md): a workspace's plan
// items by filter, each with one status, paged on (time, key) so equal times never repeat or skip a row.
import { approvalState, latestApprovals } from "./data";
import type { Db } from "./db";
import type { Approval } from "./formats/approved";

export const CONTENT_SHOWS = ["next", "approval", "held", "missed", "failed", "posted"] as const;
export type ContentShow = (typeof CONTENT_SHOWS)[number];
export type ContentStatus = "posted" | "failed" | "held" | "missed" | "needs_approval" | "approved";

export interface ContentRow {
  key: string;
  account: string;
  platform: string | null;
  format: string | null;
  title: string | null;
  name: string;
  /** Unix seconds: when it was posted (posted), when its job last failed (failed), else when it's due; null: an
   *  unscheduled item on hold. */
  at: number | null;
  status: ContentStatus;
}

/** A cursor that isn't one this list handed out. */
export class ContentCursorError extends Error {}

/** The first status that applies: posted, failed, held, missed, needs approval (none, or not for this time), approved. */
export function itemStatus(
  i: { posted: boolean; jobFailed: boolean; hold: boolean; dueAt: number | null; approval: Approval | undefined },
  now: number,
): ContentStatus {
  if (i.posted) return "posted";
  if (i.jobFailed) return "failed";
  if (i.hold) return "held";
  if (i.dueAt !== null && i.dueAt < now) return "missed";
  return approvalState(i.approval, i.dueAt) === "approved" ? "approved" : "needs_approval";
}

// Each filter: the time it lists by, what it keeps, its order, and whether it reads `now` (?7).
const AT_DUE = "p.due_at";
/** Where an unscheduled held item sorts: after every real time (the year 9999), so the cursor never meets a NULL. */
const UNDATED = 253402300799;
const FILTERS: Record<ContentShow, { at: string; where: string; desc: boolean; now: boolean }> = {
  next: { at: AT_DUE, where: "x.item_key IS NULL AND p.due_at >= ?7", desc: false, now: true },
  approval: { at: AT_DUE, where: "x.item_key IS NULL AND p.due_at >= ?7 AND p.hold = 0", desc: false, now: true },
  held: { at: `COALESCE(p.due_at, ${UNDATED})`, where: "x.item_key IS NULL AND p.hold <> 0", desc: false, now: false },
  missed: {
    at: AT_DUE,
    where: "x.item_key IS NULL AND p.hold = 0 AND p.due_at < ?7 AND (j.state IS NULL OR j.state <> 'failed')",
    desc: true,
    now: true,
  },
  failed: { at: "j.updated_at", where: "x.item_key IS NULL AND j.state = 'failed'", desc: true, now: false },
  posted: { at: "COALESCE(x.published_at, x.at)", where: "x.item_key IS NOT NULL", desc: true, now: false },
};

interface Raw {
  item_key: string;
  account: string;
  platform: string | null;
  format: string | null;
  title: string | null;
  name: string;
  hold: number;
  due_at: number | null;
  posted_key: string | null;
  job_state: string | null;
  at: number;
}

export async function contentList(
  db: Db,
  workspaceId: string,
  now: number,
  q: { show: ContentShow; account?: string; platform?: string; cursor?: string; limit?: number },
): Promise<{ rows: ContentRow[]; next: string | null }> {
  const f = FILTERS[q.show];
  const limit = Math.min(Math.max(q.limit ?? 50, 1), 100);
  let after: { at: number; key: string } | null = null;
  if (q.cursor) {
    const m = /^(\d+):(.+)$/.exec(q.cursor);
    if (!m) throw new ContentCursorError("bad cursor");
    after = { at: Number(m[1]), key: m[2] };
  }
  const [cmp, dir] = f.desc ? ["<", "DESC"] : [">", "ASC"];
  // item keys are shared by every workspace: another workspace's posted or job row must not colour a status here
  const sql = `SELECT p.item_key, p.account, a.platform, p.format, p.title, p.name, p.hold, p.due_at,
      x.item_key AS posted_key, j.state AS job_state, ${f.at} AS at
    FROM plan_items p
    LEFT JOIN posted x ON x.item_key = p.item_key AND x.workspace_id = p.workspace_id
    LEFT JOIN jobs j ON j.item_key = p.item_key AND j.workspace_id = p.workspace_id
    LEFT JOIN accounts a ON a.id = p.account AND a.workspace_id = p.workspace_id
    WHERE p.workspace_id = ?1 AND ${f.where}
      AND (CAST(?2 AS TEXT) IS NULL OR p.account = ?2)
      AND (CAST(?3 AS TEXT) IS NULL OR a.platform = ?3)
      AND (CAST(?4 AS BIGINT) IS NULL OR ${f.at} ${cmp} ?4 OR (${f.at} = ?4 AND p.item_key ${cmp} ?5))
    ORDER BY ${f.at} ${dir}, p.item_key ${dir}
    LIMIT ?6`;
  const want = limit + 1;
  const out: ContentRow[] = [];
  for (;;) {
    // ?7 is bound only where it's used: an unused parameter is an error on Postgres
    const args = [workspaceId, q.account ?? null, q.platform ?? null, after?.at ?? null, after?.key ?? "", want];
    if (f.now) args.push(now);
    const raw = (
      await db
        .prepare(sql)
        .bind(...args)
        .all<Raw>()
    ).results;
    const approvals = await latestApprovals(
      db,
      raw.map((r) => r.item_key),
    );
    for (const r of raw) {
      const status = itemStatus(
        {
          posted: r.posted_key !== null,
          jobFailed: r.job_state === "failed",
          hold: !!r.hold,
          dueAt: r.due_at,
          approval: approvals.get(r.item_key),
        },
        now,
      );
      // "approval" is the one filter SQL can't finish: whether the latest approval matches the time is read here
      if (q.show === "approval" && status !== "needs_approval") continue;
      out.push({
        key: r.item_key,
        account: r.account,
        platform: r.platform,
        format: r.format,
        title: r.title,
        name: r.name,
        at: Number(r.at) === UNDATED ? null : Number(r.at),
        status,
      });
    }
    if (q.show !== "approval" || out.length >= want || raw.length < want) break;
    const last = raw[raw.length - 1];
    after = { at: Number(last.at), key: last.item_key };
  }
  const rows = out.slice(0, limit);
  const last = rows[rows.length - 1];
  return { rows, next: out.length > limit && last ? `${last.at ?? UNDATED}:${last.key}` : null };
}
