-- Generated from packages/schema (pnpm --filter @bongsu/schema generate): don't edit by hand.

-- A published item put back in the plan on a cycle: each copy is made as a draft ahead of its time and needs its own approval.
CREATE TABLE "repeats" (
  "workspace_id" TEXT NOT NULL,
  "item_key" TEXT NOT NULL,
  "every_days" INTEGER NOT NULL CHECK ("every_days" BETWEEN 1 AND 365),
  "tz" TEXT NOT NULL,
  "until_at" BIGINT,
  "times" INTEGER,
  "made" INTEGER NOT NULL DEFAULT 0,
  "anchor_at" BIGINT NOT NULL,
  "next_at" BIGINT,
  "created_by" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  PRIMARY KEY ("workspace_id", "item_key")
);
CREATE INDEX "repeats_next" ON "repeats" ("next_at");
ALTER TABLE "plan_items" ADD COLUMN "repeat_of" TEXT;
ALTER TABLE "drafts" ADD COLUMN "repeat_of" TEXT;
