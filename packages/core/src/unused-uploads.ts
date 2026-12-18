// Uploads no draft used, in the upkeep run: a file in a workspace's <folder>/_uploads/ (from the app or the agent API)
// that's a week old and that no open draft or plan item names moves to <folder>/_unused/. Move only, as the posted
// media's cleanup: nothing is deleted; the owner empties _unused/ by hand. Each workspace is looked at once a day.
import { canAfford, type StepDeps } from "./budget";
import { CLEANUP_UNIT_CALLS } from "./cleanup";
import type { Env } from "./env";
import { unusedPath, uploadsPath } from "./media/folders";
import { mediaStores } from "./media/index";
import { MediaRefused } from "./media/store";
import { workspaceSettings } from "./workspaces";

export const UNUSED_AFTER_S = 7 * 86400;
const EVERY_S = 86400;
/** Finding a store's _uploads/ (two levels) and listing it, with a token when none is cached. */
export const SWEEP_UNIT_CALLS = 4;
const MARK = "unused_uploads:";

export async function sweepUploads(env: Env, deps: StepDeps): Promise<{ moved: number }> {
  const nowS = Math.floor(deps.now.getTime() / 1000);
  let moved = 0;
  const due = await env.DB.prepare(
    `SELECT w.id FROM workspaces w LEFT JOIN settings s ON s.key = ?1 || w.id
       WHERE w.archived_at IS NULL AND (s.updated_at IS NULL OR s.updated_at <= ?2)
       ORDER BY COALESCE(s.updated_at, 0) LIMIT 2`,
  )
    .bind(MARK, nowS - EVERY_S)
    .all<{ id: string }>();
  for (const { id: ws } of due.results) {
    const folder = (await workspaceSettings(env.DB, ws)).mediaFolder;
    const stores = (await mediaStores(env, deps.fetch, ws)).uploadable;
    let whole = true;
    for (const store of stores) {
      if (!canAfford(deps, SWEEP_UNIT_CALLS)) {
        whole = false;
        break;
      }
      const dir = await store.resolve(uploadsPath(folder));
      if (!dir) continue;
      for (const f of await store.list(dir.id)) {
        if (f.folder || Date.parse(f.modifiedAt) / 1000 > nowS - UNUSED_AFTER_S || (await used(env, ws, f.id)))
          continue;
        if (!canAfford(deps, CLEANUP_UNIT_CALLS)) {
          whole = false;
          break;
        }
        try {
          await store.move(f.id, unusedPath(folder));
          moved++;
        } catch (e) {
          if (!(e instanceof MediaRefused)) throw e;
          console.log(`unused uploads ${ws}: ${f.name}: ${e.message}`); // stays in _uploads/, tried again tomorrow
        }
      }
      if (!whole) break;
    }
    // a workspace cut short is looked at again next run
    if (whole)
      await env.DB.prepare(
        "INSERT INTO settings (key, value, updated_at) VALUES (?1, '', ?2) ON CONFLICT (key) DO UPDATE SET updated_at = excluded.updated_at",
      )
        .bind(MARK + ws, nowS)
        .run();
  }
  return { moved };
}

/** Whether an open draft or a plan item of the workspace names the file. `_` in an id matches any character in LIKE:
 *  at worst a file is kept that could have moved. */
async function used(env: Env, ws: string, id: string): Promise<boolean> {
  const like = `%"${id}"%`;
  const r = await env.DB.prepare(
    `SELECT 1 AS x FROM drafts WHERE workspace_id = ?1 AND status = 'draft' AND payload LIKE ?2
     UNION ALL SELECT 1 AS x FROM plan_items WHERE workspace_id = ?1 AND media LIKE ?2 LIMIT 1`,
  )
    .bind(ws, like)
    .first();
  return r !== null;
}
