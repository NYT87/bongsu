-- Generated from packages/schema (pnpm --filter @bongsu/schema generate): don't edit by hand.

-- A read-only preview link to one plan item, for people without an account; signed, expires, revocable.
CREATE TABLE share_links (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  item_key TEXT NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  PRIMARY KEY (id)
);
CREATE INDEX share_links_item ON share_links (workspace_id, item_key);
-- A comment a visitor left through a share link.
CREATE TABLE share_comments (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  item_key TEXT NOT NULL,
  link_id TEXT NOT NULL REFERENCES share_links (id),
  name TEXT,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (id)
);
CREATE INDEX share_comments_item ON share_comments (workspace_id, item_key, created_at);
