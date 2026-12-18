// Preview links (#245): a read-only view of one plan item for people without an account, who can leave comments.
// The token is `<id>.<exp>.<HMAC of "share/<id>.<exp>">` (the media links' key and check), and the row makes it
// revocable. A link never approves: comments are not part of the approval snapshot and these functions touch only
// share_links and share_comments.
import type { Db } from "./db";
import { hmacHex, validSig } from "./media";

export const SHARE_S = 7 * 86400;
const MAX_COMMENTS = 50;

export class ShareError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 429,
  ) {
    super(message);
  }
}

const hex = (bytes: number) =>
  [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

interface LinkRow {
  id: string;
  expires_at: number;
}
export interface Share {
  id: string;
  workspaceId: string;
  key: string;
  expiresAt: number;
}

export async function linkUrl(secret: string, base: string, row: LinkRow): Promise<string> {
  const sig = await hmacHex(secret, `share/${row.id}.${row.expires_at}`);
  return `${base.replace(/\/$/, "")}/#/share/${row.id}.${row.expires_at}.${sig}`;
}

export async function createShareLink(
  db: Db,
  secret: string,
  base: string,
  o: { workspaceId: string; key: string; userId: string | null },
  nowS: number,
): Promise<{ id: string; url: string; expires_at: number }> {
  const row = { id: `sl_${hex(16)}`, expires_at: nowS + SHARE_S };
  await db
    .prepare(
      "INSERT INTO share_links (id, workspace_id, item_key, created_by, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )
    .bind(row.id, o.workspaceId, o.key, o.userId, nowS, row.expires_at)
    .run();
  return { ...row, url: await linkUrl(secret, base, row) };
}

/** The live link a token names, or null for every kind of failure (bad, tampered, expired, revoked, unknown). */
export async function shareFor(db: Db, secret: string, token: string, nowS: number): Promise<Share | null> {
  const m = /^(sl_[0-9a-f]{32})\.(\d+)\.([0-9a-f]{64})$/.exec(token);
  if (!m || Number(m[2]) < nowS || !(await validSig(secret, `share/${m[1]}.${m[2]}`, m[3]))) return null;
  const row = await db
    .prepare(
      "SELECT id, workspace_id, item_key, expires_at FROM share_links WHERE id = ?1 AND revoked_at IS NULL AND expires_at >= ?2",
    )
    .bind(m[1], nowS)
    .first<{ id: string; workspace_id: string; item_key: string; expires_at: number }>();
  return row ? { id: row.id, workspaceId: row.workspace_id, key: row.item_key, expiresAt: row.expires_at } : null;
}

export async function shareLinks(
  db: Db,
  secret: string,
  base: string,
  workspaceId: string,
  key: string,
  nowS: number,
): Promise<{ id: string; url: string; expires_at: number }[]> {
  const { results } = await db
    .prepare(
      "SELECT id, expires_at FROM share_links WHERE workspace_id = ?1 AND item_key = ?2 AND revoked_at IS NULL AND expires_at >= ?3 ORDER BY created_at, id",
    )
    .bind(workspaceId, key, nowS)
    .all<LinkRow>();
  return Promise.all(results.map(async (r) => ({ ...r, url: await linkUrl(secret, base, r) })));
}

export async function revokeShareLink(db: Db, workspaceId: string, id: string, nowS: number): Promise<boolean> {
  const { results } = await db
    .prepare(
      "UPDATE share_links SET revoked_at = ?3 WHERE id = ?1 AND workspace_id = ?2 AND revoked_at IS NULL RETURNING id",
    )
    .bind(id, workspaceId, nowS)
    .all();
  return results.length > 0;
}

/** When an item is removed: a later item with the same key must not show through an old link. */
export async function revokeItemLinks(db: Db, workspaceId: string, key: string, nowS: number): Promise<void> {
  await db
    .prepare("UPDATE share_links SET revoked_at = ?3 WHERE workspace_id = ?1 AND item_key = ?2 AND revoked_at IS NULL")
    .bind(workspaceId, key, nowS)
    .run();
}

export async function addShareComment(
  db: Db,
  link: Share,
  o: { name?: string | null; text: string },
  nowS: number,
): Promise<{ id: string; name: string | null; text: string; at: number }> {
  const text = String(o.text ?? "").trim();
  const name = String(o.name ?? "").trim();
  if (!text || text.length > 2000) throw new ShareError("write a comment of 1 to 2000 characters", 400);
  if (name.length > 80) throw new ShareError("the name is 80 characters at most", 400);
  const n = await db
    .prepare("SELECT COUNT(*) AS n FROM share_comments WHERE link_id = ?1")
    .bind(link.id)
    .first<{ n: number }>();
  // spam control, and it bounds the notifications one link can cause
  if ((n?.n ?? 0) >= MAX_COMMENTS) throw new ShareError("this link has reached its comment limit", 429);
  const c = { id: `sc_${hex(8)}`, name: name || null, text, at: nowS };
  await db
    .prepare(
      "INSERT INTO share_comments (id, workspace_id, item_key, link_id, name, body, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )
    .bind(c.id, link.workspaceId, link.key, link.id, c.name, text, nowS)
    .run();
  return c;
}

/** Oldest first; `linkId` limits them to one link's (what a visitor sees). */
export async function shareComments(
  db: Db,
  workspaceId: string,
  key: string,
  linkId?: string,
): Promise<{ id: string; name: string | null; text: string; at: number }[]> {
  const { results } = await db
    .prepare(
      `SELECT id, name, body, created_at FROM share_comments WHERE workspace_id = ?1 AND item_key = ?2${linkId ? " AND link_id = ?3" : ""} ORDER BY created_at, id`,
    )
    .bind(...(linkId ? [workspaceId, key, linkId] : [workspaceId, key]))
    .all<{ id: string; name: string | null; body: string; created_at: number }>();
  return results.map((r) => ({ id: r.id, name: r.name, text: r.body, at: r.created_at }));
}
