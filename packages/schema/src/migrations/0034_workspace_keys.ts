// Item keys are per workspace (#197): (workspace_id, key) becomes the identity of every table keyed by an item key or
// a platform id, so two workspaces can plan, approve and publish the same name (or watch the same video). The key-only
// constraints go, and with them 0033's unique indexes, which the new keys replace. Keys were unique before, so every
// row fits. SQLite rebuilds each table (create, copy, drop, rename, its lookup indexes again); Postgres swaps the
// constraints in place.
import type { Step } from "../migrate";
import type { Tables } from "../types";

interface Rebuild {
  table: string;
  /** The columns as they are, in order, the key column without its PRIMARY KEY / UNIQUE. */
  columns: string[];
  /** The new identity: the primary key, or for jobs (whose id is its primary key) a unique pair. */
  key: [string, string];
  unique?: true;
  /** The non-unique lookup indexes the table keeps. */
  indexes: string[];
  /** 0033's unique index the key replaces. */
  replaces: string;
  /** Postgres: the key-only constraint to drop. */
  constraint: string;
}

const REBUILDS: Rebuild[] = [
  {
    table: "plan_items",
    columns: [
      "item_key TEXT NOT NULL",
      "account TEXT NOT NULL",
      "folder TEXT NOT NULL",
      "name TEXT NOT NULL",
      "format TEXT",
      "options TEXT NOT NULL DEFAULT '{}'",
      "due_at INTEGER",
      "hold INTEGER NOT NULL DEFAULT 0",
      "note TEXT",
      "sort INTEGER NOT NULL DEFAULT 0",
      "created_at INTEGER NOT NULL",
      "updated_at INTEGER NOT NULL",
      "updated_by TEXT",
      "content TEXT NOT NULL DEFAULT 'repo' CHECK (content IN ('repo', 'db'))",
      "caption TEXT",
      "comment TEXT",
      "comment2 TEXT",
      "alt TEXT",
      "media TEXT",
      "draft_id TEXT",
      "title TEXT",
      "texts_at INTEGER",
      "texts_by TEXT",
      "workspace_id TEXT NOT NULL DEFAULT 'default'",
      "texts TEXT",
    ],
    key: ["workspace_id", "item_key"],
    indexes: [
      "CREATE INDEX plan_items_workspace_due ON plan_items (workspace_id, due_at);",
      "CREATE INDEX plan_items_account_due ON plan_items (account, due_at);",
    ],
    replaces: "plan_items_ws_key",
    constraint: "plan_items_pkey",
  },
  {
    table: "posted",
    columns: [
      "item_key TEXT NOT NULL",
      "account TEXT NOT NULL",
      "media_id TEXT",
      "permalink TEXT",
      "source TEXT NOT NULL DEFAULT 'scheduler' CHECK (source IN ('scheduler', 'manual', 'import'))",
      "at INTEGER NOT NULL DEFAULT (unixepoch())",
      "published_at INTEGER",
      "workspace_id TEXT NOT NULL DEFAULT 'default'",
    ],
    key: ["workspace_id", "item_key"],
    indexes: ["CREATE INDEX posted_account_published ON posted (account, published_at);"],
    replaces: "posted_ws_key",
    constraint: "posted_pkey",
  },
  {
    table: "jobs",
    columns: [
      "id INTEGER PRIMARY KEY",
      "item_key TEXT NOT NULL",
      "kind TEXT NOT NULL",
      "account TEXT NOT NULL",
      "due_at INTEGER NOT NULL",
      "state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'container_created', 'published', 'done', 'refused', 'failed', 'held'))",
      "container_id TEXT",
      "children TEXT",
      "media_id TEXT",
      "permalink TEXT",
      "attempts INTEGER NOT NULL DEFAULT 0",
      "last_error TEXT",
      "dry_run INTEGER NOT NULL DEFAULT 1",
      "created_at INTEGER NOT NULL",
      "updated_at INTEGER NOT NULL",
      "payload TEXT NOT NULL DEFAULT '{}'",
      "notified_at INTEGER",
      "workspace_id TEXT NOT NULL DEFAULT 'default'",
    ],
    key: ["workspace_id", "item_key"],
    unique: true,
    indexes: [
      "CREATE INDEX jobs_workspace ON jobs (workspace_id, state);",
      "CREATE INDEX jobs_state_due ON jobs (state, due_at);",
    ],
    replaces: "jobs_ws_key",
    constraint: "jobs_item_key_key",
  },
  {
    table: "post_results",
    columns: [
      "item_key TEXT NOT NULL",
      "account TEXT NOT NULL",
      "media_id TEXT NOT NULL",
      "median_views REAL",
      "fetched_at INTEGER NOT NULL",
      "workspace_id TEXT NOT NULL DEFAULT 'default'",
    ],
    key: ["workspace_id", "item_key"],
    indexes: [],
    replaces: "post_results_ws_key",
    constraint: "post_results_pkey",
  },
  {
    table: "trial_posts",
    columns: [
      "item_key TEXT NOT NULL",
      "account TEXT NOT NULL",
      "media_id TEXT",
      "permalink TEXT",
      "published_at INTEGER",
      "at INTEGER NOT NULL DEFAULT (unixepoch())",
      "workspace_id TEXT NOT NULL DEFAULT 'default'",
    ],
    key: ["workspace_id", "item_key"],
    indexes: [],
    replaces: "trial_posts_ws_key",
    constraint: "trial_posts_pkey",
  },
  {
    table: "shorts_comments",
    columns: [
      "video_id TEXT NOT NULL",
      "channel TEXT NOT NULL",
      "file TEXT NOT NULL",
      "label TEXT",
      "sort INTEGER NOT NULL DEFAULT 0",
      "created_at INTEGER NOT NULL DEFAULT 0",
      "text TEXT",
      "workspace_id TEXT NOT NULL DEFAULT 'default'",
    ],
    key: ["workspace_id", "video_id"],
    indexes: [],
    replaces: "shorts_comments_ws_video",
    constraint: "shorts_comments_pkey",
  },
  {
    table: "shorts_commented",
    columns: [
      "video_id TEXT NOT NULL",
      "channel TEXT NOT NULL",
      "date_pt TEXT NOT NULL",
      "thread_id TEXT",
      "label TEXT",
      "source TEXT NOT NULL DEFAULT 'scheduler' CHECK (source IN ('scheduler', 'manual', 'import'))",
      "at INTEGER NOT NULL DEFAULT (unixepoch())",
      "workspace_id TEXT NOT NULL DEFAULT 'default'",
    ],
    key: ["workspace_id", "video_id"],
    indexes: [],
    replaces: "shorts_commented_ws_video",
    constraint: "shorts_commented_pkey",
  },
  {
    table: "comment_polls",
    columns: [
      "media_id TEXT NOT NULL",
      "platform TEXT NOT NULL",
      "account TEXT NOT NULL",
      "item_key TEXT",
      "since INTEGER NOT NULL",
      "checked_at INTEGER NOT NULL DEFAULT 0",
      "workspace_id TEXT NOT NULL DEFAULT 'default'",
    ],
    key: ["workspace_id", "media_id"],
    indexes: [],
    replaces: "comment_polls_ws_media",
    constraint: "comment_polls_pkey",
  },
  // a post two workspaces watch (an account connected in both) has the same comment ids in each
  {
    table: "comments",
    columns: [
      "id TEXT NOT NULL",
      "platform TEXT NOT NULL CHECK (platform IN ('ig', 'yt'))",
      "account TEXT NOT NULL",
      "media_id TEXT NOT NULL",
      "item_key TEXT",
      "author TEXT NOT NULL",
      "text TEXT NOT NULL",
      "at INTEGER NOT NULL",
      "own INTEGER NOT NULL DEFAULT 0",
      "seen INTEGER NOT NULL DEFAULT 0",
      "reply_text TEXT",
      "replied_at INTEGER",
      "workspace_id TEXT NOT NULL DEFAULT 'default'",
    ],
    key: ["workspace_id", "id"],
    indexes: ["CREATE INDEX comments_unseen ON comments (seen, own, at);"],
    replaces: "",
    constraint: "comments_pkey",
  },
];

const keyClause = (r: Rebuild) => `${r.unique ? "UNIQUE" : "PRIMARY KEY"} (${r.key.join(", ")})`;

const sqliteRebuild = (r: Rebuild) => {
  const names = r.columns.map((c) => c.split(" ")[0]).join(", ");
  return [
    `CREATE TABLE ${r.table}_new (\n  ${[...r.columns, keyClause(r)].join(",\n  ")}\n);`,
    `INSERT INTO ${r.table}_new (${names}) SELECT ${names} FROM ${r.table};`,
    `DROP TABLE ${r.table};`,
    `ALTER TABLE ${r.table}_new RENAME TO ${r.table};`,
    ...r.indexes,
  ].join("\n");
};

const postgresSwap = (r: Rebuild) =>
  [
    `ALTER TABLE ${r.table} DROP CONSTRAINT ${r.constraint}, ADD ${keyClause(r)};`,
    ...(r.replaces ? [`DROP INDEX ${r.replaces};`] : []),
  ].join("\n");

/** The neutral schema after the change: the key column loses its own constraint, the table gets the pair. */
function apply(t: Tables) {
  for (const r of REBUILDS) {
    const table = t[r.table];
    const c = table.columns[r.key[1]];
    delete c.primaryKey;
    delete c.unique;
    c.notNull = true;
    if (r.unique) table.unique = [r.key];
    else table.primaryKey = r.key;
    table.indexes = (table.indexes ?? []).filter((i) => i.name !== r.replaces);
  }
}

export const steps: Step[] = [
  {
    sql: { sqlite: REBUILDS.map(sqliteRebuild).join("\n"), postgres: REBUILDS.map(postgresSwap).join("\n") },
    apply,
  },
];
