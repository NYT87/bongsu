-- Generated from packages/schema (pnpm --filter @bongsu/schema generate): don't edit by hand.

ALTER TABLE plan_items DROP CONSTRAINT plan_items_pkey, ADD PRIMARY KEY (workspace_id, item_key);
DROP INDEX plan_items_ws_key;
ALTER TABLE posted DROP CONSTRAINT posted_pkey, ADD PRIMARY KEY (workspace_id, item_key);
DROP INDEX posted_ws_key;
ALTER TABLE jobs DROP CONSTRAINT jobs_item_key_key, ADD UNIQUE (workspace_id, item_key);
DROP INDEX jobs_ws_key;
ALTER TABLE post_results DROP CONSTRAINT post_results_pkey, ADD PRIMARY KEY (workspace_id, item_key);
DROP INDEX post_results_ws_key;
ALTER TABLE trial_posts DROP CONSTRAINT trial_posts_pkey, ADD PRIMARY KEY (workspace_id, item_key);
DROP INDEX trial_posts_ws_key;
ALTER TABLE shorts_comments DROP CONSTRAINT shorts_comments_pkey, ADD PRIMARY KEY (workspace_id, video_id);
DROP INDEX shorts_comments_ws_video;
ALTER TABLE shorts_commented DROP CONSTRAINT shorts_commented_pkey, ADD PRIMARY KEY (workspace_id, video_id);
DROP INDEX shorts_commented_ws_video;
ALTER TABLE comment_polls DROP CONSTRAINT comment_polls_pkey, ADD PRIMARY KEY (workspace_id, media_id);
DROP INDEX comment_polls_ws_media;
ALTER TABLE comments DROP CONSTRAINT comments_pkey, ADD PRIMARY KEY (workspace_id, id);
