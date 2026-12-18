-- Generated from packages/schema (pnpm --filter @bongsu/schema generate): don't edit by hand.

-- A reusable text (sign-off, hashtag set, call to action) of a workspace, or of one of its accounts.
CREATE TABLE "snippets" (
  "id" TEXT PRIMARY KEY,
  "workspace_id" TEXT NOT NULL,
  "account" TEXT,
  "name" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL
);
CREATE INDEX "snippets_ws" ON "snippets" ("workspace_id", "name");
