// The dashboard's Content list (docs/superpowers/specs/2026-11-29-desktop-creator-view-design.md): a workspace's plan
// items by filter, each with one status, paged on (time, key) so equal times never repeat or skip a row.
import { approvalState, latestApprovals } from "./data";
import type { Db } from "./db";
import type { Approval } from "./formats/approved";

export const CONTENT_SHOWS = ["all", "next", "approval", "held", "missed", "failed", "posted"] as const;
export type ContentShow = (typeof CONTENT_SHOWS)[number];
export type ContentStatus = "posted" | "failed" | "held" | "missed" | "needs_approval" | "approved";

export interface ContentRow {
  key: string;
  account: string;
  platform: string | null;
  format: string | null;
  title: string | null;
  name: string;
  /** Unix seconds: when it was posted (posted; all, once posted), when its job last failed (failed), else when it's
   *  due; null: an unscheduled item. */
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
/** Where an unscheduled item sorts, soonest first: after every real time (the year 9999), so the cursor never meets a
 *  NULL. Newest first it sorts as 0, last too. */
const UNDATED = 253402300799;
const FILTERS: Record<ContentShow, { at: string; where: string; desc: boolean; now: boolean }> = {
  all: { at: "COALESCE(x.published_at, x.at, p.due_at, 0)", where: "1 = 1", desc: true, now: false },
  next: { at: AT_DUE, where: "x.item_key IS NULL AND p.due_at >= ?7", desc: false, now: true },
  // approved (approvalState) is: the item's latest approval is for its time; a failed job is "failed", not this
  approval: {
    at: AT_DUE,
    where: `x.item_key IS NULL AND p.due_at >= ?7 AND p.hold = 0 AND (j.state IS NULL OR j.state <> 'failed')
      AND NOT EXISTS (SELECT 1 FROM approvals ap WHERE ap.workspace_id = p.workspace_id AND ap.item_key = p.item_key
        AND ap.due_at = p.due_at
        AND ap.id = (SELECT MAX(id) FROM approvals WHERE workspace_id = p.workspace_id AND item_key = p.item_key))`,
    desc: false,
    now: true,
  },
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
  const undated = f.desc ? 0 : UNDATED;
  const limit = Math.min(Math.max(q.limit ?? 50, 1), 100);
  let after: { at: number; key: string } | null = null;
  if (q.cursor) {
    const m = /^(\d{1,15}):(.+)$/.exec(q.cursor);
    if (!m) throw new ContentCursorError("bad cursor");
    after = { at: Number(m[1]), key: m[2] };
  }
  const [cmp, dir] = f.desc ? ["<", "DESC"] : [">", "ASC"];
  // keys are per workspace: another workspace's posted or job row under the same key isn't this item's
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
  // ?7 is bound only where it's used: an unused parameter is an error on Postgres
  const args = [workspaceId, q.account ?? null, q.platform ?? null, after?.at ?? null, after?.key ?? "", limit + 1];
  if (f.now) args.push(now);
  const raw = (
    await db
      .prepare(sql)
      .bind(...args)
      .all<Raw>()
  ).results;
  const approvals = await latestApprovals(
    db,
    workspaceId,
    raw.map((r) => r.item_key),
  );
  const out: ContentRow[] = raw.map((r) => ({
    key: r.item_key,
    account: r.account,
    platform: r.platform,
    format: r.format,
    title: r.title,
    name: r.name,
    at: Number(r.at) === undated ? null : Number(r.at),
    status: itemStatus(
      {
        posted: r.posted_key !== null,
        jobFailed: r.job_state === "failed",
        hold: !!r.hold,
        dueAt: r.due_at,
        approval: approvals.get(r.item_key),
      },
      now,
    ),
  }));
  const rows = out.slice(0, limit);
  const last = rows[rows.length - 1];
  return { rows, next: out.length > limit && last ? `${last.at ?? undated}:${last.key}` : null };
}
