-- Generated from packages/schema (pnpm --filter @bongsu/schema generate): don't edit by hand.

ALTER TABLE "approvals" ADD COLUMN "workspace_id" TEXT;
ALTER TABLE "media_cleanup" ADD COLUMN "workspace_id" TEXT;
UPDATE approvals SET workspace_id = COALESCE(
  (SELECT ac.workspace_id FROM accounts ac WHERE ac.id = approvals.account),
  (SELECT x.workspace_id FROM posted x WHERE x.item_key = approvals.item_key),
  (SELECT j.workspace_id FROM jobs j WHERE j.item_key = approvals.item_key),
  (SELECT j.workspace_id FROM jobs j WHERE j.item_key = 'trial:' || approvals.item_key),
  (SELECT p.workspace_id FROM plan_items p WHERE p.item_key = approvals.item_key));
UPDATE media_cleanup SET workspace_id = COALESCE(
  (SELECT p.workspace_id FROM plan_items p WHERE p.item_key = media_cleanup.item_key),
  (SELECT x.workspace_id FROM posted x WHERE x.item_key = media_cleanup.item_key));
DROP INDEX "approvals_key";
CREATE INDEX "approvals_ws_key" ON "approvals" ("workspace_id", "item_key", "id");
