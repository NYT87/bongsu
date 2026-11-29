// Approvals and media_cleanup carry their workspace (#197): item keys are shared by every workspace, so an approval
// read by key alone could count for another workspace's item under the same key. Existing rows take the workspace of
// the approval's account, else the key's `posted` row, its job (or its trial copy's), then its plan item: after a
// clash the plan item is the newer workspace's, while `posted` and `jobs` still name the old one. A media_cleanup row
// takes its plan item's, then `posted`'s. A row none of them names keeps NULL: no scoped read matches it.
import type { Step } from "../migrate";

const backfill = `UPDATE approvals SET workspace_id = COALESCE(
  (SELECT ac.workspace_id FROM accounts ac WHERE ac.id = approvals.account),
  (SELECT x.workspace_id FROM posted x WHERE x.item_key = approvals.item_key),
  (SELECT j.workspace_id FROM jobs j WHERE j.item_key = approvals.item_key),
  (SELECT j.workspace_id FROM jobs j WHERE j.item_key = 'trial:' || approvals.item_key),
  (SELECT p.workspace_id FROM plan_items p WHERE p.item_key = approvals.item_key));
UPDATE media_cleanup SET workspace_id = COALESCE(
  (SELECT p.workspace_id FROM plan_items p WHERE p.item_key = media_cleanup.item_key),
  (SELECT x.workspace_id FROM posted x WHERE x.item_key = media_cleanup.item_key));`;

export const steps: Step[] = [
  {
    addColumn: {
      table: "approvals",
      name: "workspace_id",
      column: { type: "text", description: "the workspace of the approved item; NULL: an older row nothing named" },
    },
  },
  {
    addColumn: {
      table: "media_cleanup",
      name: "workspace_id",
      column: { type: "text", description: "the workspace of the item; NULL: an older row nothing named" },
    },
  },
  { sql: { sqlite: backfill, postgres: backfill } },
  { dropIndex: { table: "approvals", name: "approvals_key" } },
  {
    createIndex: {
      table: "approvals",
      index: { name: "approvals_ws_key", columns: ["workspace_id", "item_key", "id"] },
    },
  },
];
