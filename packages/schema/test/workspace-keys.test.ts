// Item keys are per workspace (#197): 0034 rebuilds the key tables with (workspace_id, key) as their identity. Every
// row is kept, the same key (or platform id) fits in two workspaces, and stays unique within one.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { TABLES } from "../src/tables";

const MIGRATION = "0034_workspace_keys.sql";
const dir = (dialect: string) => join(__dirname, "../../../migrations", dialect);
const files = (dialect: string) =>
  readdirSync(dir(dialect))
    .filter((f) => /^\d+_.+\.sql$/.test(f) && f < MIGRATION)
    .sort()
    .map((f) => readFileSync(join(dir(dialect), f), "utf8"));
const migration = (dialect: string) => readFileSync(join(dir(dialect), MIGRATION), "utf8");

// two rows per table, in two workspaces, each with every NOT NULL column set
const row = (table: string, cols: string, values: (n: number) => string) =>
  ["a", "b"].map((ws, n) => `INSERT INTO ${table} (${cols}, workspace_id) VALUES (${values(n)}, '${ws}');`);
const SEED = [
  ...row(
    "plan_items",
    "item_key, account, folder, name, created_at, updated_at, due_at",
    (n) => `'reel:P/k${n}', 'acc', 'f', 'k${n}', 0, 0, ${n}`,
  ),
  ...row("posted", "item_key, account, at", (n) => `'reel:P/k${n}', 'acc', 0`),
  ...row(
    "jobs",
    "item_key, kind, account, due_at, created_at, updated_at",
    (n) => `'reel:P/k${n}', 'video', 'acc', 0, 0, 0`,
  ),
  ...row("post_results", "item_key, account, media_id, fetched_at", (n) => `'reel:P/k${n}', 'acc', 'm${n}', 0`),
  ...row("trial_posts", "item_key, account, at", (n) => `'reel:P/k${n}', 'acc', 0`),
  ...row("shorts_comments", "video_id, channel, file", (n) => `'vid${n}', 'ch', 'f'`),
  ...row("shorts_commented", "video_id, channel, date_pt, at", (n) => `'vid${n}', 'ch', 'd', 0`),
  ...row("comment_polls", "media_id, platform, account, since", (n) => `'m${n}', 'ig', 'acc', 0`),
  ...row(
    "comments",
    "id, platform, account, media_id, author, text, at",
    (n) => `'ig:c${n}', 'ig', 'acc', 'm${n}', 'x', 't', 0`,
  ),
].join("\n");
const TABLE_NAMES = [
  "plan_items",
  "posted",
  "jobs",
  "post_results",
  "trial_posts",
  "shorts_comments",
  "shorts_commented",
  "comment_polls",
  "comments",
];
const COUNT = TABLE_NAMES.map((t) => `SELECT '${t}' AS t, COUNT(*) AS n FROM ${t}`).join(" UNION ALL ");
// k0 and vid0 / m0 / c0 are workspace a's: b may have its own
const SAME_KEY_ELSEWHERE = [
  "INSERT INTO plan_items (item_key, account, folder, name, created_at, updated_at, workspace_id) VALUES ('reel:P/k0', 'acc', 'f', 'k0', 0, 0, 'b');",
  "INSERT INTO posted (item_key, account, at, workspace_id) VALUES ('reel:P/k0', 'acc', 0, 'b');",
  "INSERT INTO jobs (item_key, kind, account, due_at, created_at, updated_at, workspace_id) VALUES ('reel:P/k0', 'video', 'acc', 0, 0, 0, 'b');",
  "INSERT INTO post_results (item_key, account, media_id, fetched_at, workspace_id) VALUES ('reel:P/k0', 'acc', 'm', 0, 'b');",
  "INSERT INTO trial_posts (item_key, account, at, workspace_id) VALUES ('reel:P/k0', 'acc', 0, 'b');",
  "INSERT INTO shorts_comments (video_id, channel, file, workspace_id) VALUES ('vid0', 'ch', 'f', 'b');",
  "INSERT INTO shorts_commented (video_id, channel, date_pt, at, workspace_id) VALUES ('vid0', 'ch', 'd', 0, 'b');",
  "INSERT INTO comment_polls (media_id, platform, account, since, workspace_id) VALUES ('m0', 'ig', 'acc', 0, 'b');",
  "INSERT INTO comments (id, platform, account, media_id, author, text, at, workspace_id) VALUES ('ig:c0', 'ig', 'acc', 'm0', 'x', 't', 0, 'b');",
].join("\n");
const SAME_KEY_SAME_WORKSPACE = [
  "INSERT INTO plan_items (item_key, account, folder, name, created_at, updated_at, workspace_id) VALUES ('reel:P/k0', 'acc', 'f', 'k0', 0, 0, 'a')",
  "INSERT INTO posted (item_key, account, at, workspace_id) VALUES ('reel:P/k0', 'acc', 0, 'a')",
  "INSERT INTO jobs (item_key, kind, account, due_at, created_at, updated_at, workspace_id) VALUES ('reel:P/k0', 'video', 'acc', 0, 0, 0, 'a')",
  "INSERT INTO shorts_commented (video_id, channel, date_pt, at, workspace_id) VALUES ('vid0', 'ch', 'd', 0, 'a')",
  "INSERT INTO comments (id, platform, account, media_id, author, text, at, workspace_id) VALUES ('ig:c0', 'ig', 'acc', 'm0', 'x', 't', 0, 'a')",
];

const counts = (rows: { t: string; n: number | string }[]) => Object.fromEntries(rows.map((r) => [r.t, Number(r.n)]));
const TWO_EACH = Object.fromEntries(TABLE_NAMES.map((t) => [t, 2]));

describe("0034_workspace_keys", () => {
  it("the key tables are identified by (workspace_id, key), with no unique index left beside them", () => {
    for (const t of ["plan_items", "posted", "post_results", "trial_posts"])
      expect(TABLES[t].primaryKey, t).toEqual(["workspace_id", "item_key"]);
    expect(TABLES.jobs.unique).toEqual([["workspace_id", "item_key"]]);
    expect(TABLES.shorts_comments.primaryKey).toEqual(["workspace_id", "video_id"]);
    expect(TABLES.shorts_commented.primaryKey).toEqual(["workspace_id", "video_id"]);
    expect(TABLES.comment_polls.primaryKey).toEqual(["workspace_id", "media_id"]);
    expect(TABLES.comments.primaryKey).toEqual(["workspace_id", "id"]);
    for (const t of TABLE_NAMES) expect(TABLES[t].indexes?.filter((i) => i.unique) ?? [], t).toEqual([]);
  });

  it("post_metrics_item and media_cleanup_item lead with workspace_id", () => {
    const idx = (table: string, name: string) => TABLES[table].indexes?.find((i) => i.name === name);
    expect(idx("post_metrics", "post_metrics_item")?.columns).toEqual(["workspace_id", "item_key", "taken_at"]);
    expect(idx("media_cleanup", "media_cleanup_item")?.columns).toEqual(["workspace_id", "item_key"]);
  });

  it("0034 keeps every row: on SQLite", () => {
    const db = new Database(":memory:");
    db.pragma("foreign_keys = OFF");
    for (const sql of files("sqlite")) db.exec(sql);
    db.exec(SEED);
    expect(counts(db.prepare(COUNT).all() as { t: string; n: number }[])).toEqual(TWO_EACH);
    db.exec(migration("sqlite"));
    expect(counts(db.prepare(COUNT).all() as { t: string; n: number }[])).toEqual(TWO_EACH);
    expect(db.prepare("SELECT id, item_key, workspace_id FROM jobs ORDER BY id").all()).toEqual([
      { id: 1, item_key: "reel:P/k0", workspace_id: "a" },
      { id: 2, item_key: "reel:P/k1", workspace_id: "b" },
    ]);
    db.exec(SAME_KEY_ELSEWHERE);
    for (const sql of SAME_KEY_SAME_WORKSPACE) expect(() => db.exec(sql), sql).toThrow(/UNIQUE/);
  });

  it("0034 keeps every row: on Postgres", async () => {
    const pg = new PGlite();
    for (const sql of files("postgres")) await pg.exec(sql);
    await pg.exec(SEED);
    expect(counts((await pg.query<{ t: string; n: number }>(COUNT)).rows)).toEqual(TWO_EACH);
    await pg.exec(migration("postgres"));
    expect(counts((await pg.query<{ t: string; n: number }>(COUNT)).rows)).toEqual(TWO_EACH);
    await pg.exec(SAME_KEY_ELSEWHERE);
    for (const sql of SAME_KEY_SAME_WORKSPACE) await expect(pg.exec(sql), sql).rejects.toThrow(/duplicate key/);
    await pg.close();
  });
});
