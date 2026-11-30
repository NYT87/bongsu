-- Generated from packages/schema (pnpm --filter @bongsu/schema generate): don't edit by hand.

CREATE TABLE plan_items_new (
  item_key TEXT NOT NULL,
  account TEXT NOT NULL,
  folder TEXT NOT NULL,
  name TEXT NOT NULL,
  format TEXT,
  options TEXT NOT NULL DEFAULT '{}',
  due_at INTEGER,
  hold INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT,
  content TEXT NOT NULL DEFAULT 'repo' CHECK (content IN ('repo', 'db')),
  caption TEXT,
  comment TEXT,
  comment2 TEXT,
  alt TEXT,
  media TEXT,
  draft_id TEXT,
  title TEXT,
  texts_at INTEGER,
  texts_by TEXT,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  texts TEXT,
  PRIMARY KEY (workspace_id, item_key)
);
INSERT INTO plan_items_new (item_key, account, folder, name, format, options, due_at, hold, note, sort, created_at, updated_at, updated_by, content, caption, comment, comment2, alt, media, draft_id, title, texts_at, texts_by, workspace_id, texts) SELECT item_key, account, folder, name, format, options, due_at, hold, note, sort, created_at, updated_at, updated_by, content, caption, comment, comment2, alt, media, draft_id, title, texts_at, texts_by, workspace_id, texts FROM plan_items;
DROP TABLE plan_items;
ALTER TABLE plan_items_new RENAME TO plan_items;
CREATE INDEX plan_items_workspace_due ON plan_items (workspace_id, due_at);
CREATE INDEX plan_items_account_due ON plan_items (account, due_at);
CREATE TABLE posted_new (
  item_key TEXT NOT NULL,
  account TEXT NOT NULL,
  media_id TEXT,
  permalink TEXT,
  source TEXT NOT NULL DEFAULT 'scheduler' CHECK (source IN ('scheduler', 'manual', 'import')),
  at INTEGER NOT NULL DEFAULT (unixepoch()),
  published_at INTEGER,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  PRIMARY KEY (workspace_id, item_key)
);
INSERT INTO posted_new (item_key, account, media_id, permalink, source, at, published_at, workspace_id) SELECT item_key, account, media_id, permalink, source, at, published_at, workspace_id FROM posted;
DROP TABLE posted;
ALTER TABLE posted_new RENAME TO posted;
CREATE INDEX posted_account_published ON posted (account, published_at);
CREATE TABLE jobs_new (
  id INTEGER PRIMARY KEY,
  item_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  account TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'container_created', 'published', 'done', 'refused', 'failed', 'held')),
  container_id TEXT,
  children TEXT,
  media_id TEXT,
  permalink TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  dry_run INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  notified_at INTEGER,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  UNIQUE (workspace_id, item_key)
);
INSERT INTO jobs_new (id, item_key, kind, account, due_at, state, container_id, children, media_id, permalink, attempts, last_error, dry_run, created_at, updated_at, payload, notified_at, workspace_id) SELECT id, item_key, kind, account, due_at, state, container_id, children, media_id, permalink, attempts, last_error, dry_run, created_at, updated_at, payload, notified_at, workspace_id FROM jobs;
DROP TABLE jobs;
ALTER TABLE jobs_new RENAME TO jobs;
CREATE INDEX jobs_workspace ON jobs (workspace_id, state);
CREATE INDEX jobs_state_due ON jobs (state, due_at);
CREATE TABLE post_results_new (
  item_key TEXT NOT NULL,
  account TEXT NOT NULL,
  media_id TEXT NOT NULL,
  median_views REAL,
  fetched_at INTEGER NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  PRIMARY KEY (workspace_id, item_key)
);
INSERT INTO post_results_new (item_key, account, media_id, median_views, fetched_at, workspace_id) SELECT item_key, account, media_id, median_views, fetched_at, workspace_id FROM post_results;
DROP TABLE post_results;
ALTER TABLE post_results_new RENAME TO post_results;
CREATE TABLE trial_posts_new (
  item_key TEXT NOT NULL,
  account TEXT NOT NULL,
  media_id TEXT,
  permalink TEXT,
  published_at INTEGER,
  at INTEGER NOT NULL DEFAULT (unixepoch()),
  workspace_id TEXT NOT NULL DEFAULT 'default',
  PRIMARY KEY (workspace_id, item_key)
);
INSERT INTO trial_posts_new (item_key, account, media_id, permalink, published_at, at, workspace_id) SELECT item_key, account, media_id, permalink, published_at, at, workspace_id FROM trial_posts;
DROP TABLE trial_posts;
ALTER TABLE trial_posts_new RENAME TO trial_posts;
CREATE TABLE shorts_comments_new (
  video_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  file TEXT NOT NULL,
  label TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0,
  text TEXT,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  PRIMARY KEY (workspace_id, video_id)
);
INSERT INTO shorts_comments_new (video_id, channel, file, label, sort, created_at, text, workspace_id) SELECT video_id, channel, file, label, sort, created_at, text, workspace_id FROM shorts_comments;
DROP TABLE shorts_comments;
ALTER TABLE shorts_comments_new RENAME TO shorts_comments;
CREATE TABLE shorts_commented_new (
  video_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  date_pt TEXT NOT NULL,
  thread_id TEXT,
  label TEXT,
  source TEXT NOT NULL DEFAULT 'scheduler' CHECK (source IN ('scheduler', 'manual', 'import')),
  at INTEGER NOT NULL DEFAULT (unixepoch()),
  workspace_id TEXT NOT NULL DEFAULT 'default',
  PRIMARY KEY (workspace_id, video_id)
);
INSERT INTO shorts_commented_new (video_id, channel, date_pt, thread_id, label, source, at, workspace_id) SELECT video_id, channel, date_pt, thread_id, label, source, at, workspace_id FROM shorts_commented;
DROP TABLE shorts_commented;
ALTER TABLE shorts_commented_new RENAME TO shorts_commented;
CREATE TABLE comment_polls_new (
  media_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  account TEXT NOT NULL,
  item_key TEXT,
  since INTEGER NOT NULL,
  checked_at INTEGER NOT NULL DEFAULT 0,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  PRIMARY KEY (workspace_id, media_id)
);
INSERT INTO comment_polls_new (media_id, platform, account, item_key, since, checked_at, workspace_id) SELECT media_id, platform, account, item_key, since, checked_at, workspace_id FROM comment_polls;
DROP TABLE comment_polls;
ALTER TABLE comment_polls_new RENAME TO comment_polls;
CREATE TABLE comments_new (
  id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('ig', 'yt')),
  account TEXT NOT NULL,
  media_id TEXT NOT NULL,
  item_key TEXT,
  author TEXT NOT NULL,
  text TEXT NOT NULL,
  at INTEGER NOT NULL,
  own INTEGER NOT NULL DEFAULT 0,
  seen INTEGER NOT NULL DEFAULT 0,
  reply_text TEXT,
  replied_at INTEGER,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  PRIMARY KEY (workspace_id, id)
);
INSERT INTO comments_new (id, platform, account, media_id, item_key, author, text, at, own, seen, reply_text, replied_at, workspace_id) SELECT id, platform, account, media_id, item_key, author, text, at, own, seen, reply_text, replied_at, workspace_id FROM comments;
DROP TABLE comments;
ALTER TABLE comments_new RENAME TO comments;
CREATE INDEX comments_unseen ON comments (seen, own, at);
