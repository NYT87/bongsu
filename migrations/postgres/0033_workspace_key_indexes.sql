-- Generated from packages/schema (pnpm --filter @bongsu/schema generate): don't edit by hand.

CREATE UNIQUE INDEX "plan_items_ws_key" ON "plan_items" ("workspace_id", "item_key");
CREATE UNIQUE INDEX "posted_ws_key" ON "posted" ("workspace_id", "item_key");
CREATE UNIQUE INDEX "jobs_ws_key" ON "jobs" ("workspace_id", "item_key");
CREATE UNIQUE INDEX "post_results_ws_key" ON "post_results" ("workspace_id", "item_key");
CREATE UNIQUE INDEX "trial_posts_ws_key" ON "trial_posts" ("workspace_id", "item_key");
CREATE UNIQUE INDEX "shorts_comments_ws_video" ON "shorts_comments" ("workspace_id", "video_id");
CREATE UNIQUE INDEX "shorts_commented_ws_video" ON "shorts_commented" ("workspace_id", "video_id");
CREATE UNIQUE INDEX "comment_polls_ws_media" ON "comment_polls" ("workspace_id", "media_id");
DROP INDEX "post_metrics_item";
CREATE INDEX "post_metrics_item" ON "post_metrics" ("workspace_id", "item_key", "taken_at");
DROP INDEX "media_cleanup_item";
CREATE INDEX "media_cleanup_item" ON "media_cleanup" ("workspace_id", "item_key");
