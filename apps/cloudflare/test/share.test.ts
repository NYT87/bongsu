// Preview links (#245): a signed link shows one plan item read-only and takes comments; it never approves.
import { env } from "cloudflare:workers";
import { appRoutes } from "@bongsu/api/pwa/routes";
import { createSession } from "@bongsu/api/pwa/session";
import type { Env } from "@bongsu/core/env";
import { beforeEach, describe, expect, it } from "vitest";
import { clearPlan, MD5, seedMediaStore, seedReel, testEnv, World } from "./world";

let w: World;
let e: Env;
let cookie = "";

const call = (path: string, body?: unknown, signedIn = true) =>
  appRoutes(w.fetch).request(
    `https://scheduler.test${path}`,
    {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", ...(signedIn && cookie ? { Cookie: cookie } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    e,
  );
const json = async (r: Response) => (await r.json()) as Record<string, any>;
const tokenOf = (url: string) => url.split("#/share/")[1];
const count = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;

async function link(key: string) {
  const r = await call("/app-api/item/share", { key });
  expect(r.status).toBe(200);
  return (await json(r)) as { id: string; url: string; expires_at: number };
}

beforeEach(async () => {
  await env.DB.batch(["sessions", "audit", "jobs"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  await clearPlan();
  w = new World();
  e = await testEnv(env, { PUBLIC_URL: "https://scheduler.test" } as Partial<Env>);
  cookie = `bongsu_session=${await createSession(env.DB, Math.floor(Date.now() / 1000), { app: "pwa", userId: "owner" })}`;
});

describe("a preview link", () => {
  it("shows the item read-only to someone signed out, without approval data", async () => {
    const { key, folder, base } = await seedReel(w, { date: "2026-10-20", time: "18:00" });
    await seedMediaStore();
    w.drivePut(`UPLOADS/${folder}/exports/shorts/instagram/${base}.mp4`, { md5: MD5, mimeType: "video/mp4" });
    const l = await link(key);
    expect(l.url).toMatch(/^https:\/\/scheduler\.test\/#\/share\/sl_[0-9a-f]{32}\.\d+\.[0-9a-f]{64}$/);
    const r = await call(`/app-api/share/${tokenOf(l.url)}`, undefined, false);
    expect(r.status).toBe(200);
    expect(r.headers.get("Set-Cookie")).toBeNull();
    const p = await json(r);
    expect(p.caption).toContain("A caption");
    expect(p.due_at).toBe("2026-10-20T09:00:00Z");
    expect(p.due).toBe("2026-10-20 18:00");
    expect(p.media[0].url).toContain("/m/");
    for (const k of ["approved", "problems", "lint", "options", "fingerprint", "workspaceId", "texts"])
      expect(p).not.toHaveProperty(k);
  });

  it("is refused the same way when tampered, expired, revoked, unknown or the item is removed", async () => {
    const { key } = await seedReel(w);
    const l = await link(key);
    const t = tokenOf(l.url);
    const get = async (tok: string) => {
      const r = await call(`/app-api/share/${tok}`, undefined, false);
      return [r.status, await r.json()];
    };
    const flipped = t.slice(0, -1) + (t.endsWith("0") ? "1" : "0");
    const unknown = `sl_${"0".repeat(32)}.${l.expires_at}.${t.split(".")[2]}`;
    const expired = await get(flipped);
    expect(expired[0]).toBe(404);
    expect(await get(unknown)).toEqual(expired);
    // an expired link: past expires_at
    await env.DB.prepare("UPDATE share_links SET expires_at = 1 WHERE id = ?1").bind(l.id).run();
    expect(await get(t)).toEqual(expired);
    await env.DB.prepare("UPDATE share_links SET expires_at = ?2 WHERE id = ?1").bind(l.id, l.expires_at).run();
    expect((await get(t))[0]).toBe(200);
    // revoked
    expect((await call("/app-api/item/share/revoke", { id: l.id })).status).toBe(200);
    expect(await get(t)).toEqual(expired);
    expect((await call("/app-api/item/share/revoke", { id: l.id })).status).toBe(404);
    // removing the item revokes its links, so the same key planned again isn't shown through an old one
    const l2 = await link(key);
    const { planRemove } = await import("@bongsu/api/agent/ops");
    await planRemove(
      { env: e, fetch: w.fetch, now: new Date(), caller: { id: "t", name: "t", scopes: [], workspaceId: "default" } },
      key,
    );
    expect(await get(tokenOf(l2.url))).toEqual(expired);
  });

  it("takes comments, shows them to the owner and notifies the workspace", async () => {
    const { key } = await seedReel(w);
    const l = await link(key);
    const t = tokenOf(l.url);
    const r = await call(`/app-api/share/${t}/comments`, { name: " Ada ", text: " Nice " }, false);
    expect(r.status).toBe(200);
    expect(r.headers.get("Set-Cookie")).toBeNull();
    expect((await json(r)).comment).toMatchObject({ name: "Ada", text: "Nice" });
    const row = await env.DB.prepare("SELECT workspace_id, link_id, item_key FROM share_comments").first();
    expect(row).toEqual({ workspace_id: "default", link_id: l.id, item_key: key });
    const owner = await json(await call(`/app-api/item/share?key=${encodeURIComponent(key)}`));
    expect(owner.comments).toHaveLength(1);
    expect(owner.links).toHaveLength(1);
    const seen = await json(await call(`/app-api/share/${t}`, undefined, false));
    expect(seen.comments[0].text).toBe("Nice");
    // the visitor's words stay out of the notification (agents read those), internal names out of the page
    const n = await env.DB.prepare("SELECT * FROM audit WHERE action = 'notify'").first();
    expect(n).toMatchObject({ workspace_id: "default" });
    expect(JSON.stringify(n)).not.toMatch(/Ada|Nice/);
    expect(seen).not.toHaveProperty("key");
    expect((await call(`/app-api/share/${t}/comments`, null, false)).status).toBe(400);
  });

  it("checks a comment's length and caps a link at 50", async () => {
    const { key } = await seedReel(w);
    const t = tokenOf((await link(key)).url);
    const c = (text: string) => call(`/app-api/share/${t}/comments`, { text }, false);
    expect((await c("   ")).status).toBe(400);
    expect((await c("x".repeat(2001))).status).toBe(400);
    // 49 already there (inserted directly: each comment through the route sends a notification), then one more
    await env.DB.batch(
      Array.from({ length: 49 }, (_, i) =>
        env.DB.prepare(
          "INSERT INTO share_comments (id, workspace_id, item_key, link_id, body, created_at) SELECT ?1, workspace_id, item_key, id, 'x', 0 FROM share_links",
        ).bind(`sc_seed${i}`),
      ),
    );
    expect((await c("the 50th")).status).toBe(200);
    expect((await c("one more")).status).toBe(429);
  });

  it("stops working when its workspace is archived, and drops comments when the item is removed", async () => {
    const { key } = await seedReel(w);
    const t = tokenOf((await link(key)).url);
    expect((await call(`/app-api/share/${t}/comments`, { text: "hi" }, false)).status).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM share_comments")).toBe(1);
    await env.DB.prepare("UPDATE workspaces SET archived_at = 1 WHERE id = 'default'").run();
    try {
      expect((await call(`/app-api/share/${t}`, undefined, false)).status).toBe(404);
      expect((await call(`/app-api/share/${t}/comments`, { text: "again" }, false)).status).toBe(404);
    } finally {
      await env.DB.prepare("UPDATE workspaces SET archived_at = NULL WHERE id = 'default'").run();
    }
    const { planRemove } = await import("@bongsu/api/agent/ops");
    await planRemove(
      { env: e, fetch: w.fetch, now: new Date(), caller: { id: "t", name: "t", scopes: [], workspaceId: "default" } },
      key,
    );
    expect(await count("SELECT COUNT(*) AS n FROM share_comments")).toBe(0);
  });

  it("makes no link for an item that isn't planned", async () => {
    const r = await call("/app-api/item/share", { key: "reel:nothing" });
    expect(r.status).toBe(404);
  });
});

describe("a preview link never approves", () => {
  const approvals = () => count("SELECT COUNT(*) AS n FROM approvals");

  it("leaves an approved item approved, and no job or plan change behind", async () => {
    const { key } = await seedReel(w); // approved
    const itemUrl = `/app-api/item?key=${encodeURIComponent(key)}`;
    const before = await json(await call(itemUrl));
    expect(before.approved).not.toBeNull();
    const plan = await env.DB.prepare("SELECT updated_at, hold FROM plan_items WHERE item_key = ?1").bind(key).first();
    const jobs = await count("SELECT COUNT(*) AS n FROM jobs");
    const n = await approvals();
    const t = tokenOf((await link(key)).url);
    await call(`/app-api/share/${t}`, undefined, false);
    await call(`/app-api/share/${t}/comments`, { text: "looks good" }, false);
    expect(await approvals()).toBe(n);
    expect(await count("SELECT COUNT(*) AS n FROM jobs")).toBe(jobs);
    expect(
      await env.DB.prepare("SELECT updated_at, hold FROM plan_items WHERE item_key = ?1").bind(key).first(),
    ).toEqual(plan);
    const after = await json(await call(itemUrl));
    expect(after.approved).toEqual(before.approved);
    expect(after.fingerprint).toBe(before.fingerprint);
  });

  it("gives a visitor with only the token no way to approve, resume or pause", async () => {
    const { key } = await seedReel(w, { approve: false });
    const t = tokenOf((await link(key)).url);
    for (const p of ["/approve/options", "/approve/verify", "/resume/options", "/pause"]) {
      const r = await call(`/app-api${p}`, { key }, false);
      expect(r.status).toBe(401);
    }
    const r = await call(`/app-api/share/${t}/approve`, {}, false);
    expect(r.status).toBe(401); // no such route: the session check answers first
    await call(`/app-api/share/${t}/comments`, { text: "hi" }, false);
    expect(await approvals()).toBe(0);
    expect((await json(await call(`/app-api/item?key=${encodeURIComponent(key)}`))).approved).toBeNull();
  });

  it("is made and revoked only by someone signed in", async () => {
    const { key } = await seedReel(w);
    expect((await call("/app-api/item/share", { key }, false)).status).toBe(401);
    expect((await call("/app-api/item/share/revoke", { id: "sl_x" }, false)).status).toBe(401);
    expect((await call("/app-api/item/share", { key: "comment:abcdefghijk" })).status).toBe(404);
  });
});
