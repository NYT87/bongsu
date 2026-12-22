// Reusable texts (/app-api/snippets): the app manages them, an agent key only reads them, and they are copied into a
// text on the client, so an approval never depends on one. Real SQL (D1).
import { env, exports } from "cloudflare:workers";
import { TOOLS } from "@bongsu/api/agent/tools";
import { appRoutes } from "@bongsu/api/pwa/routes";
import { createSession } from "@bongsu/api/pwa/session";
import type { Env } from "@bongsu/core/env";
import { sha256Hex } from "@bongsu/core/formats/approved";
import { addMember } from "@bongsu/core/people";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { approve, clearPlan, MD5, seedReel, testEnv, World } from "./world";

const origFetch = globalThis.fetch;
const KEY = "bongsu_snippetsreadsnippetsreadsni";
let w: World;
let e: Env;
let cookie: string;

type Snip = { id: string; name: string; text: string; account: string | null };
type Answer = { snippets?: Snip[]; accounts?: string[]; error?: string };
const app = async (
  path: string,
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = { Cookie: cookie },
) => {
  const r = await appRoutes(w.fetch).request(
    `https://bongsu.test/app-api/${path}`,
    {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    e,
  );
  return { status: r.status, json: (await r.json().catch(() => ({}))) as Answer };
};
const agent = async (path: string) => {
  const r = await exports.default.fetch(`https://scheduler.test${path}`, {
    headers: { Authorization: `Bearer ${KEY}` },
  });
  return { status: r.status, json: (await r.json()) as { snippets: Snip[] } };
};

beforeEach(async () => {
  w = new World();
  globalThis.fetch = w.fetch;
  await clearPlan();
  e = await testEnv(env, { PUBLIC_URL: "https://bongsu.test", RP_ID: "bongsu.test" } as Partial<Env>);
  await env.DB.batch(
    [
      "DELETE FROM snippets",
      "DELETE FROM sessions",
      "DELETE FROM api_keys",
      "DELETE FROM memberships WHERE user_id = 'eve'",
      "DELETE FROM users WHERE id = 'eve'",
      "INSERT INTO users (id, email, name, created_at) VALUES ('eve', 'eve@example.com', 'Eve', 0)",
    ].map((s) => env.DB.prepare(s)),
  );
  await addMember(env.DB, "default", "eve", "editor", 0);
  cookie = `bongsu_session=${await createSession(env.DB, Math.floor(Date.now() / 1000), { userId: "eve" })}`;
  await env.DB.prepare(
    "INSERT INTO api_keys (id, name, key_hash, scopes, workspace_id) VALUES ('kr', 'kr', ?1, '[\"read\"]', 'default')",
  )
    .bind(await sha256Hex(KEY))
    .run();
});
afterEach(() => {
  globalThis.fetch = origFetch;
});

describe("snippets in the app", () => {
  it("an editor adds, lists, edits and deletes them", async () => {
    const all = await app("snippets", "POST", { name: "Sign-off", text: "Thanks!", account: null });
    expect(all.status).toBe(200);
    await app("snippets", "POST", { name: "Travel tags", text: "#travel", account: "demo_travel" });
    const list = await app("snippets");
    expect(list.json.snippets?.map((s) => [s.name, s.account])).toEqual([
      ["Sign-off", null],
      ["Travel tags", "demo_travel"],
    ]);
    expect(list.json.accounts).toContain("demo_travel");

    const id = list.json.snippets![0].id;
    await env.DB.prepare("UPDATE snippets SET updated_at = 1 WHERE id = ?1").bind(id).run();
    const edited = await app("snippets", "POST", { id, name: "Sign-off", text: "See you!", account: null });
    expect(edited.json.snippets?.find((s) => s.id === id)?.text).toBe("See you!");
    const row = await env.DB.prepare("SELECT updated_at FROM snippets WHERE id = ?1")
      .bind(id)
      .first<{ updated_at: number }>();
    expect(row!.updated_at).toBeGreaterThan(1);

    expect((await app(`snippets/${id}`, "DELETE")).json.snippets?.map((s) => s.name)).toEqual(["Travel tags"]);
    expect((await app(`snippets/${id}`, "DELETE")).status).toBe(404);
    expect((await app("snippets", "POST", { id, name: "x", text: "y" })).status).toBe(404);
  });

  it("refuses bad input", async () => {
    const bad = (b: unknown) => app("snippets", "POST", b).then((r) => r.status);
    expect(await bad({ name: " ", text: "x" })).toBe(400);
    expect(await bad({ name: "a", text: "x".repeat(2201) })).toBe(400);
    expect(await bad({ name: "a", text: "x", account: "nope" })).toBe(400);
    expect(await bad(null)).toBe(400);
    expect(await bad({ id: "", name: "a", text: "x" })).toBe(400);
    await env.DB.prepare(
      "INSERT INTO workspaces (id, name, created_at) VALUES ('b', 'Workspace B', 0) ON CONFLICT (id) DO NOTHING",
    ).run();
    await env.DB.prepare(
      "INSERT INTO accounts (id, workspace_id, platform, handle, created_at, updated_at) VALUES ('b_shop', 'b', 'instagram', 'b_shop', 0, 0) ON CONFLICT (id) DO NOTHING",
    ).run();
    expect(await bad({ name: "a", text: "x", account: "b_shop" })).toBe(400); // another workspace's account
    expect((await app("snippets")).json.snippets).toEqual([]);
  });

  it("approval stays human: a snippet never changes an approved text, inserting one does", async () => {
    const { key, folder, base } = await seedReel(w, { approve: false });
    w.drivePut(`UPLOADS/${folder}/exports/shorts/instagram/${base}.mp4`, { md5: MD5, mimeType: "video/mp4" });
    const get = async () =>
      (await (
        await appRoutes(w.fetch).request(
          `https://bongsu.test/app-api/item?key=${encodeURIComponent(key)}`,
          { headers: { Cookie: cookie } },
          e,
        )
      ).json()) as { approved: { matches: boolean }; media: { id: string }[]; caption: string; comment: string };
    const shown = await get();
    await approve(key, {
      due: "2026-10-20 18:00",
      caption: shown.caption,
      comment: shown.comment,
      media: [{ driveId: shown.media[0].id, md5: MD5 }],
    });
    const matches = async () => (await get()).approved.matches;
    expect(await matches()).toBe(true);
    const saved = await app("snippets", "POST", { name: "Tags", text: "#snippet", account: "demo_travel" });
    const id = saved.json.snippets![0].id;
    await app("snippets", "POST", { id, name: "Tags", text: "#changed", account: null });
    await app(`snippets/${id}`, "DELETE");
    expect(await matches()).toBe(true);
    // inserting is an ordinary text edit: it needs a new approval
    const texts = await app("item/texts", "POST", { key, caption: "A caption #snippet" });
    expect(texts.status).toBe(200);
    expect(await matches()).toBe(false);
  });

  it("an agent key can't write them", async () => {
    const r = await app("snippets", "POST", { name: "a", text: "b" }, { Authorization: `Bearer ${KEY}` });
    expect(r.status).toBe(401);
    expect((await app("snippets", "GET", undefined, { Authorization: `Bearer ${KEY}` })).status).toBe(401);
    expect((await app("snippets")).json.snippets).toEqual([]);
  });
});

describe("snippets for agents", () => {
  it("a read key lists the workspace's, or those of one account, over REST and MCP", async () => {
    await app("snippets", "POST", { name: "All", text: "everyone", account: null });
    await app("snippets", "POST", { name: "Travel", text: "#travel", account: "demo_travel" });
    await app("snippets", "POST", { name: "Running", text: "#run", account: "demo_running" });
    const names = (r: { json: { snippets: Snip[] } }) => r.json.snippets.map((s) => s.name);
    expect(names(await agent("/v1/snippets"))).toEqual(["All", "Running", "Travel"]);
    expect(names(await agent("/v1/snippets?account=demo_travel"))).toEqual(["All", "Travel"]);

    const m = await exports.default.fetch("https://scheduler.test/mcp", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "list_snippets", arguments: { account: "demo_travel" } },
      }),
    });
    const out = (await m.json()) as { result: { content: { text: string }[] } };
    expect((JSON.parse(out.result.content[0].text) as { snippets: Snip[] }).snippets.map((s) => s.name)).toEqual([
      "All",
      "Travel",
    ]);
  });

  it("has no tool that changes them", () => {
    const tools = TOOLS.filter((t) => t.name.includes("snippet"));
    expect(tools.map((t) => [t.name, t.scope])).toEqual([["list_snippets", "read"]]);
  });
});
