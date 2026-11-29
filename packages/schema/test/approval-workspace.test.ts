// 0032_approval_workspace: an approval takes the workspace of its account, else of the key's `posted` row, its job (or
// its trial copy's), then its plan item; a media_cleanup row the plan item's, then `posted`'s. Each row below has its
// source and, where there is one, a lower source naming another workspace, so the order shows. A row nothing names
// keeps NULL and stays.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";

const MIGRATION = "0032_approval_workspace.sql";
const dir = (dialect: string) => join(__dirname, "../../../migrations", dialect);
const files = (dialect: string) =>
  readdirSync(dir(dialect))
    .filter((f) => /^\d+_.+\.sql$/.test(f) && f < MIGRATION)
    .sort()
    .map((f) => readFileSync(join(dir(dialect), f), "utf8"));
const migration = (dialect: string) => readFileSync(join(dir(dialect), MIGRATION), "utf8");

const approval = (key: string, account: string | null) =>
  `INSERT INTO approvals (item_key, media, approved_at, approved_by, due_at, account) VALUES ('${key}', '[]', 'x', 'owner@app', 1, ${account ? `'${account}'` : "NULL"});`;
const plan = (key: string, ws: string) =>
  `INSERT INTO plan_items (item_key, account, folder, name, created_at, updated_at, workspace_id) VALUES ('${key}', 'x', 'f', '${key}', 0, 0, '${ws}');`;
const posted = (key: string, ws: string) =>
  `INSERT INTO posted (item_key, account, at, workspace_id) VALUES ('${key}', 'x', 0, '${ws}');`;
const job = (key: string, ws: string) =>
  `INSERT INTO jobs (item_key, kind, account, due_at, created_at, updated_at, workspace_id) VALUES ('${key}', 'video', 'x', 0, 0, 0, '${ws}');`;
const cleanup = (key: string) =>
  `INSERT INTO media_cleanup (store, media_id, item_key) VALUES ('drive', 'm-${key}', '${key}');`;

const SEED = [
  "INSERT INTO workspaces (id, name, created_at) VALUES ('b', 'B', 0), ('c', 'C', 0);",
  "INSERT INTO accounts (id, workspace_id, platform, handle, created_at, updated_at) VALUES ('acc_b', 'b', 'instagram', 'demo_travel', 0, 0);",
  approval("reel:p/account", "acc_b"),
  posted("reel:p/account", "c"),
  approval("reel:p/posted", "gone"),
  posted("reel:p/posted", "b"),
  job("reel:p/posted", "c"),
  approval("reel:p/job", null),
  job("reel:p/job", "b"),
  job("trial:reel:p/job", "c"),
  approval("reel:p/trial", null),
  job("trial:reel:p/trial", "b"),
  plan("reel:p/trial", "c"),
  approval("reel:p/plan", null),
  plan("reel:p/plan", "b"),
  approval("reel:p/nothing", "gone"),
  cleanup("reel:p/clean"),
  plan("reel:p/clean", "b"),
  posted("reel:p/clean", "c"),
  cleanup("reel:p/posted"),
  cleanup("reel:p/nothing"),
].join("\n");

const APPROVALS = [
  { item_key: "reel:p/account", workspace_id: "b" },
  { item_key: "reel:p/job", workspace_id: "b" },
  { item_key: "reel:p/nothing", workspace_id: null },
  { item_key: "reel:p/plan", workspace_id: "b" },
  { item_key: "reel:p/posted", workspace_id: "b" },
  { item_key: "reel:p/trial", workspace_id: "b" },
];
const CLEANUP = [
  { item_key: "reel:p/clean", workspace_id: "b" },
  { item_key: "reel:p/nothing", workspace_id: null },
  { item_key: "reel:p/posted", workspace_id: "b" },
];
const Q_APPROVALS = "SELECT item_key, workspace_id FROM approvals ORDER BY item_key";
const Q_CLEANUP = "SELECT item_key, workspace_id FROM media_cleanup ORDER BY item_key";

describe("0032_approval_workspace", () => {
  it("on SQLite: backfills each row's workspace in order, and keeps the ones nothing names", () => {
    const db = new Database(":memory:");
    db.pragma("foreign_keys = OFF");
    for (const sql of files("sqlite")) db.exec(sql);
    db.exec(SEED);
    db.exec(migration("sqlite"));
    expect(db.prepare(Q_APPROVALS).all()).toEqual(APPROVALS);
    expect(db.prepare(Q_CLEANUP).all()).toEqual(CLEANUP);
  });

  it("on Postgres: the same", async () => {
    const pg = new PGlite();
    for (const sql of files("postgres")) await pg.exec(sql);
    await pg.exec(SEED);
    await pg.exec(migration("postgres"));
    expect((await pg.query(Q_APPROVALS)).rows).toEqual(APPROVALS);
    expect((await pg.query(Q_CLEANUP)).rows).toEqual(CLEANUP);
    await pg.close();
  });
});
