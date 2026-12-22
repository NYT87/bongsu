// Reusable texts (sign-offs, hashtag sets, calls to action). Inserting one copies it into a text on the client, so
// nothing points at a snippet and approvals (which hash the texts) never depend on one.
import type { Db } from "./db";

export type Snippet = { id: string; name: string; text: string; account: string | null };

const NAME_MAX = 60;
// Instagram's caption limit. A YouTube description takes more, but a snippet is a short piece of it.
const TEXT_MAX = 2200;

// Checked in the write itself, so an account removed meanwhile never gets a snippet (the removal cleans up after).
const ACCOUNT_EXISTS =
  "(CAST(?5 AS TEXT) IS NULL OR EXISTS (SELECT 1 FROM accounts WHERE id = ?5 AND workspace_id = ?2))";

/** The reason a snippet can't be saved, or null. */
export function snippetProblem(s: { id?: unknown; name?: unknown; text?: unknown; account?: unknown }): string | null {
  if (s === null || typeof s !== "object") return "body must be an object";
  if (s.id !== undefined && (typeof s.id !== "string" || !s.id)) return "id must be a non-empty string";
  if (typeof s.name !== "string" || !s.name.trim() || s.name.trim().length > NAME_MAX)
    return `name: 1 to ${NAME_MAX} characters`;
  if (typeof s.text !== "string" || !s.text.trim() || s.text.length > TEXT_MAX)
    return `text: 1 to ${TEXT_MAX} characters`;
  if (s.account != null && typeof s.account !== "string") return "account must be an account id or null";
  return null;
}

/** The workspace's snippets; with `account`, those for every account plus that account's. */
export async function listSnippets(db: Db, workspaceId: string, account?: string): Promise<Snippet[]> {
  const st = account
    ? db
        .prepare(
          "SELECT id, name, body, account FROM snippets WHERE workspace_id = ?1 AND (account IS NULL OR account = ?2) ORDER BY name, id",
        )
        .bind(workspaceId, account)
    : db
        .prepare("SELECT id, name, body, account FROM snippets WHERE workspace_id = ?1 ORDER BY name, id")
        .bind(workspaceId);
  const { results } = await st.all<{ id: string; name: string; body: string; account: string | null }>();
  return results.map((r) => ({ id: r.id, name: r.name, text: r.body, account: r.account }));
}

/** Add a snippet, or change the one with `id`; null when that id isn't one of the workspace's or the account is gone. */
export async function saveSnippet(
  db: Db,
  workspaceId: string,
  s: { id?: string; name: string; text: string; account: string | null },
  nowS: number,
): Promise<string | null> {
  const name = s.name.trim();
  if (s.id) {
    const row = await db
      .prepare(
        `UPDATE snippets SET name = ?3, body = ?4, account = ?5, updated_at = ?6 WHERE id = ?1 AND workspace_id = ?2 AND ${ACCOUNT_EXISTS} RETURNING id`,
      )
      .bind(s.id, workspaceId, name, s.text, s.account, nowS)
      .first<{ id: string }>();
    return row?.id ?? null;
  }
  const id = `sn_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const row = await db
    .prepare(
      `INSERT INTO snippets (id, workspace_id, account, name, body, created_at, updated_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?6 WHERE ${ACCOUNT_EXISTS.replaceAll("?5", "?3")} RETURNING id`,
    )
    .bind(id, workspaceId, s.account, name, s.text, nowS)
    .first<{ id: string }>();
  return row?.id ?? null;
}

export async function deleteSnippet(db: Db, workspaceId: string, id: string): Promise<boolean> {
  const row = await db
    .prepare("DELETE FROM snippets WHERE id = ?1 AND workspace_id = ?2 RETURNING id")
    .bind(id, workspaceId)
    .first<{ id: string }>();
  return !!row;
}
