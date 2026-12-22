// The dashboard's Content list (/admin-api/content): the workspace's plan items by filter, each row a link to the item
// in the creator app.
import { env, exports } from "cloudflare:workers";
import { createSession } from "@bongsu/api/pwa/session";
import { addApproval } from "@bongsu/core/data";
import { beforeEach, describe, expect, it } from "vitest";
import { clearPlan, testEnv } from "./world";

const nowS = () => Math.floor(Date.now() / 1000);
const H = 3600;

async function item(key: string, o: { account?: string; due: number | null; hold?: boolean; title?: string }) {
  await env.DB.prepare(
    "INSERT INTO plan_items (item_key, format, account, folder, name, due_at, options, hold, sort, created_at, updated_at, workspace_id, title) VALUES (?1, 'video', ?2, 'demo/CONTENT/20261201_DEMO', ?3, ?4, '{}', ?5, 0, 0, 0, 'default', ?6)",
  )
    .bind(key, o.account ?? "demo_travel", key.split("/").pop(), o.due, o.hold ? 1 : 0, o.title ?? null)
    .run();
}
const approve = (key: string, dueAt: number, account = "demo_travel") =>
  addApproval(env.DB, {
    key,
    workspaceId: "default",
    account,
    dueAt,
    captionSha256: "x",
    commentSha256: null,
    altSha256: null,
    media: [],
    approvedAt: "2026-11-01T00:00:00Z",
    approvedBy: "owner@app",
  });
const job = (key: string, state: string, updatedAt: number, ws = "default") =>
  env.DB.prepare(
    "INSERT INTO jobs (item_key, kind, account, due_at, state, payload, created_at, updated_at, workspace_id) VALUES (?1, 'video', 'demo_travel', 1, ?2, '{}', 0, ?3, ?4)",
  )
    .bind(key, state, updatedAt, ws)
    .run();
const posted = (key: string, publishedAt: number, ws = "default") =>
  env.DB.prepare(
    "INSERT INTO posted (item_key, account, source, at, published_at, workspace_id) VALUES (?1, 'demo_travel', 'scheduler', ?2, ?2, ?3)",
  )
    .bind(key, publishedAt, ws)
    .run();

async function setRole(userId: string, role: string) {
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO users (id, name, created_at, instance_admin) VALUES (?1, ?1, 0, 0) ON CONFLICT (id) DO NOTHING",
    ).bind(userId),
    env.DB.prepare(
      "INSERT INTO memberships (workspace_id, user_id, role, created_at) VALUES ('default', ?1, ?2, 0) ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = ?2",
    ).bind(userId, role),
  ]);
}
type Row = { key: string; account: string; platform: string; label: string; title: string; due: string | null };
type Rows = {
  status: number;
  json: { timezone: string; rows: (Row & Record<string, unknown>)[]; next: string | null };
};
async function get(query = "", userId = "owner"): Promise<Rows> {
  const token = await createSession(env.DB, nowS(), { app: "dashboard", userId });
  const r = await exports.default.fetch(`https://scheduler.test/admin-api/content${query}`, {
    headers: { Cookie: `bongsu_admin=${token}` },
  });
  return { status: r.status, json: (await r.json()) as Rows["json"] };
}
const keys = async (query: string) => (await get(query)).json.rows.map((r) => r.key);

let t: number;
beforeEach(async () => {
  await clearPlan();
  await env.DB.batch(["DELETE FROM jobs", "DELETE FROM drafts"].map((s) => env.DB.prepare(s)));
  await testEnv(env);
  t = nowS();
  // a little of everything, across two Instagram accounts and a YouTube channel
  await item("reel:D/later", { due: t + 5 * H, title: "Later one" });
  await approve("reel:D/later", t + 5 * H);
  await item("reel:D/soon", { due: t + H, account: "demo_running" }); // not approved
  await item("reel:D/moved", { due: t + 2 * H, account: "main" });
  await approve("reel:D/moved", t + 3 * H, "main"); // approved for another time
  await item("reel:D/held", { due: t + 4 * H, hold: true });
  await item("reel:D/missed", { due: t - 2 * H });
  await item("reel:D/missed2", { due: t - H });
  await item("reel:D/failed", { due: t - 3 * H });
  await job("reel:D/failed", "failed", t - 60);
  await item("reel:D/posted", { due: t - 5 * H });
  await posted("reel:D/posted", t - 5 * H + 30);
  await env.DB.prepare(
    "INSERT INTO drafts (id, kind, account, payload, source, created_by, status, created_at, updated_at, workspace_id) VALUES ('d_one', 'reel', 'demo_travel', '{\"caption\":\"A draft caption\"}', 'api', 'key:k', 'draft', 0, 0, 'default')",
  ).run();
});

describe("the dashboard's content list", () => {
  it("opens on next to be posted, soonest first", async () => {
    const r = await get();
    expect(r.status).toBe(200);
    expect(r.json.timezone).toBe("Asia/Seoul");
    expect(r.json.rows.map((x) => [x.key, x.status])).toEqual([
      ["reel:D/soon", "needs_approval"],
      ["reel:D/moved", "needs_approval"],
      ["reel:D/held", "held"],
      ["reel:D/later", "approved"],
    ]);
    expect(r.json.rows[3]).toMatchObject({
      account: "demo_travel",
      platform: "instagram",
      label: "Reel",
      title: "Later one",
      due_at: new Date((t + 5 * H) * 1000).toISOString().replace(/\.000Z$/, "Z"),
    });
    expect(r.json.rows[0].title).toBe("soon"); // no title: the name
    expect(r.json.rows[1]).toMatchObject({ platform: "youtube" });
    expect(r.json.next).toBeNull();
  });

  it("each filter lists its own items", async () => {
    expect(await keys("?show=next")).toEqual(["reel:D/soon", "reel:D/moved", "reel:D/held", "reel:D/later"]);
    expect(await keys("?show=approval")).toEqual(["reel:D/soon", "reel:D/moved"]);
    expect(await keys("?show=held")).toEqual(["reel:D/held"]);
    expect(await keys("?show=missed")).toEqual(["reel:D/missed2", "reel:D/missed"]);
    expect((await get("?show=failed")).json.rows).toMatchObject([{ key: "reel:D/failed", status: "failed" }]);
    expect((await get("?show=posted")).json.rows).toMatchObject([{ key: "reel:D/posted", status: "posted" }]);
    expect((await get("?show=drafts")).json.rows).toMatchObject([
      { key: "d_one", account: "demo_travel", status: "draft", title: "A draft caption", href: "/?w=default#/drafts" },
    ]);
  });

  it("account and platform narrow the list", async () => {
    expect(await keys("?account=demo_running")).toEqual(["reel:D/soon"]);
    expect(await keys("?platform=youtube")).toEqual(["reel:D/moved"]);
    expect(await keys("?platform=instagram")).toEqual(["reel:D/soon", "reel:D/held", "reel:D/later"]);
    expect(await keys("?show=missed&account=demo_running")).toEqual([]);
  });

  it("pages don't repeat or skip ties", async () => {
    await clearPlan();
    for (const k of ["reel:T/c", "reel:T/a", "reel:T/b"]) await item(k, { due: t + H });
    // the list's own default of 50 is too many to see paging: the route takes no limit, so ask the core here
    const { contentList } = await import("@bongsu/core/content-list");
    const first = await contentList(env.DB, "default", t, { show: "next", limit: 2 });
    expect(first.rows.map((r) => r.key)).toEqual(["reel:T/a", "reel:T/b"]);
    expect(first.next).toBe(`${t + H}:reel:T/b`);
    const second = await contentList(env.DB, "default", t, { show: "next", limit: 2, cursor: first.next ?? "" });
    expect(second.rows.map((r) => r.key)).toEqual(["reel:T/c"]);
    expect(second.next).toBeNull();
    // through the route too: the cursor carries on from the last row
    expect(await keys(`?cursor=${encodeURIComponent(`${t + H}:reel:T/a`)}`)).toEqual(["reel:T/b", "reel:T/c"]);
    // Needs approval leaves approved items out in SQL, and pages past them
    await approve("reel:T/a", t + H);
    const appr = await contentList(env.DB, "default", t, { show: "approval", limit: 1 });
    expect(appr.rows.map((r) => r.key)).toEqual(["reel:T/b"]);
    const appr2 = await contentList(env.DB, "default", t, { show: "approval", limit: 1, cursor: appr.next ?? "" });
    expect([appr2.rows.map((r) => r.key), appr2.next]).toEqual([["reel:T/c"], null]);
    // only the latest approval counts (one for another time needs approving again); a failed job is "failed"
    await approve("reel:T/c", t + H);
    await approve("reel:T/c", t + 9 * H);
    expect(await keys("?show=approval")).toEqual(["reel:T/b", "reel:T/c"]);
    await job("reel:T/b", "failed", t);
    expect(await keys("?show=approval")).toEqual(["reel:T/c"]);
  });

  it("on hold lists unscheduled items too, after the dated ones, and pages through them", async () => {
    await item("reel:D/undated-b", { due: null, hold: true });
    await item("reel:D/undated-a", { due: null, hold: true });
    await item("reel:D/unscheduled", { due: null }); // not held: no filter lists it
    const r = await get("?show=held");
    expect(r.json.rows.map((x) => [x.key, x.due, x.due_at])).toEqual([
      ["reel:D/held", expect.any(String), expect.any(String)],
      ["reel:D/undated-a", null, null],
      ["reel:D/undated-b", null, null],
    ]);
    const { contentList } = await import("@bongsu/core/content-list");
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await contentList(env.DB, "default", t, { show: "held", limit: 1, cursor });
      seen.push(...page.rows.map((x) => x.key));
      cursor = page.next ?? undefined;
    } while (cursor);
    expect(seen).toEqual(["reel:D/held", "reel:D/undated-a", "reel:D/undated-b"]);
    for (const show of ["next", "missed", "approval"])
      expect(await keys(`?show=${show}`), show).not.toContain("reel:D/unscheduled");
  });

  it("another workspace's posted or failed row under the same key changes nothing here", async () => {
    // item keys are shared by every workspace: rows of workspace b under this workspace's keys
    await posted("reel:D/soon", t, "b");
    await job("reel:D/later", "failed", t, "b");
    expect((await get()).json.rows.map((x) => [x.key, x.status])).toEqual([
      ["reel:D/soon", "needs_approval"],
      ["reel:D/moved", "needs_approval"],
      ["reel:D/held", "held"],
      ["reel:D/later", "approved"],
    ]);
    expect(await keys("?show=posted")).toEqual(["reel:D/posted"]);
    expect(await keys("?show=failed")).toEqual(["reel:D/failed"]);
  });

  it("rows link to the item in the creator app, in this workspace", async () => {
    const r = await get("?show=held");
    expect(r.json.rows[0].href).toBe(`/?w=default#/item/${encodeURIComponent("reel:D/held")}`);
  });

  it("all content: every state but drafts, newest first and undated last, paged and narrowed", async () => {
    await item("reel:D/undated-a", { due: null });
    await item("reel:D/undated-b", { due: null, hold: true });
    await env.DB.prepare(
      "INSERT INTO plan_items (item_key, format, account, folder, name, due_at, options, hold, sort, created_at, updated_at, workspace_id) VALUES ('reel:D/theirs', 'video', 'b_shop', 'demo', 'theirs', ?1, '{}', 0, 0, 0, 0, 'b')",
    )
      .bind(t + H)
      .run();
    const all = [
      ["reel:D/later", "approved"],
      ["reel:D/held", "held"],
      ["reel:D/moved", "needs_approval"],
      ["reel:D/soon", "needs_approval"],
      ["reel:D/missed2", "missed"],
      ["reel:D/missed", "missed"],
      ["reel:D/failed", "failed"],
      ["reel:D/posted", "posted"],
      ["reel:D/undated-b", "held"],
      ["reel:D/undated-a", "needs_approval"],
    ];
    const r = await get("?show=all");
    expect(r.json.rows.map((x) => [x.key, x.status])).toEqual(all);
    expect(r.json.rows.slice(-2).map((x) => [x.due, x.due_at])).toEqual([
      [null, null],
      [null, null],
    ]);
    const { contentList } = await import("@bongsu/core/content-list");
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await contentList(env.DB, "default", t, { show: "all", limit: 1, cursor });
      seen.push(...page.rows.map((x) => x.key));
      cursor = page.next ?? undefined;
    } while (cursor);
    expect(seen).toEqual(all.map(([key]) => key));
    expect(await keys("?show=all&platform=youtube")).toEqual(["reel:D/moved"]);
  });

  it("an editor reads it, a creator is sent to the app", async () => {
    await setRole("edd", "editor");
    await setRole("cee", "creator");
    expect((await get("", "edd")).status).toBe(200);
    const c = await get("", "cee");
    expect([c.status, c.json]).toEqual([403, { error: "creators use the Bongsu app", app: true }]);
  });

  it("an app session is refused", async () => {
    const token = await createSession(env.DB, nowS(), { app: "pwa", userId: "owner" });
    const r = await exports.default.fetch("https://scheduler.test/admin-api/content", {
      headers: { Cookie: `bongsu_session=${token}` },
    });
    expect(r.status).toBe(401);
  });

  it("a draft's title is its first non-empty text, whatever field holds it", async () => {
    await env.DB.batch(
      [
        ["d_texts", 3, "{}", '{"title":"A texts-only title"}'],
        ["d_newline", 2, '{"title":"","caption":"\\nSecond line"}', null],
        ["d_none", 1, "{}", null],
      ].map((d) =>
        env.DB.prepare(
          "INSERT INTO drafts (id, kind, account, payload, texts, source, created_by, status, created_at, updated_at, workspace_id) VALUES (?1, 'reel', 'demo_travel', ?3, ?4, 'api', 'key:k', 'draft', ?2, ?2, 'default')",
        ).bind(...d),
      ),
    );
    expect((await get("?show=drafts")).json.rows.map((r) => [r.key, r.title])).toEqual([
      ["d_texts", "A texts-only title"],
      ["d_newline", "Second line"],
      ["d_none", "Untitled draft"],
      ["d_one", "A draft caption"],
    ]);
  });

  it("a bad show or cursor is refused", async () => {
    expect((await get("?show=everything")).status).toBe(400);
    expect((await get("?cursor=nope")).status).toBe(400);
    expect((await get(`?cursor=${"9".repeat(16)}:reel%3AD%2Fsoon`)).status).toBe(400);
    expect((await get("?account=a%20b")).status).toBe(400);
  });
});
