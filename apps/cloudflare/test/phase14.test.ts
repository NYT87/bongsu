// Phase 14: the texts live only in D1. The scheduler posts its own copy and reads nothing from the repo; agents can set
// the texts directly (plan_add / plan_update / shorts_add), and a repo item's are copied there by an importer.
import { env, exports } from "cloudflare:workers";
import { sha256Hex } from "@bongsu/core/formats/approved";
import { tick } from "@bongsu/core/tick";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { approve, approveShort, clearPlan, igHappyPath, MD5, planItem, seedReel, testEnv, World } from "./world";

const KEY = "bongsu_allallallallallallallallal";
const AT = new Date("2026-10-20T09:32:00Z"); // 18:32 KST
let w: World;
let hosts: string[];
const origFetch = globalThis.fetch;
const req = (path: string, body?: object) =>
  exports.default.fetch(`https://scheduler.test${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const tracked: typeof fetch = (input, init) => {
  hosts.push(new URL(new Request(input as RequestInfo, init).url).hostname);
  return w.fetch(input, init);
};

beforeEach(async () => {
  await env.DB.batch(
    ["api_keys", "audit", "rate_limits", "jobs", "locks"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
  await env.DB.prepare("INSERT INTO api_keys (id, name, key_hash, scopes) VALUES ('k_all', 'test', ?1, ?2)")
    .bind(await sha256Hex(KEY), JSON.stringify(["read", "draft", "pause", "plan"]))
    .run();
  await clearPlan();
  w = new World();
  hosts = [];
  globalThis.fetch = w.fetch;
});
afterEach(() => {
  globalThis.fetch = origFetch;
});

describe("texts in the database only", () => {
  it("publishing reads nothing from GitLab: the caption and comments come from the item's own copy", async () => {
    await seedReel(w, { comment2: "Second" });
    igHappyPath(w);
    const e = await testEnv(env);
    for (let i = 0; i < 3; i++) await tick(e, { fetch: tracked, now: new Date(AT.getTime() + i * 5 * 60_000) });
    expect(w.calls.find((c) => c.slug === "INSTAGRAM_POST_IG_USER_MEDIA")!.args.caption).toBe(
      "A caption\n\nWhere next?\n\n#travel",
    );
    expect(w.calls.filter((c) => c.slug === "INSTAGRAM_POST_IG_MEDIA_COMMENTS").map((c) => c.args.message)).toEqual([
      "📍 Somewhere. Have you been?",
      "Second",
    ]);
    expect(hosts).not.toContain("gitlab.com");
  });

  it("a repo item whose texts were never copied is refused, saying how to copy them", async () => {
    const key = await planItem({ folder: "vlogs/CONTENT/20260823_LISBON", name: "short2_y", time: "18:00" });
    w.drive.set("drive_y", { md5: MD5, mimeType: "video/mp4" });
    await approve(key, {
      due: "2026-10-20 18:00",
      caption: "A caption",
      comment: null,
      media: [{ driveId: "drive_y", md5: MD5 }],
    });
    await tick(await testEnv(env), { fetch: w.fetch, now: AT });
    const job = await env.DB.prepare("SELECT state, last_error FROM jobs").first<{
      state: string;
      last_error: string;
    }>();
    expect(job).toMatchObject({
      state: "refused",
      last_error: `no caption in the scheduler: add one in the app or with \`bongsu texts set ${key}\``,
    });
    const item = (await (await req(`/v1/items/${encodeURIComponent(key)}`)).json()) as {
      texts_source: { by: string | null; repo_files: { caption: string } };
    };
    expect(item.texts_source).toMatchObject({
      by: null,
      repo_files: { caption: "channels/vlogs/CONTENT/20260823_LISBON/shorts/instagram/short2_y.txt" },
    });
  });

  it("an agent renames an approved item and it stays approved and is published", async () => {
    const { key } = await seedReel(w);
    const rename = async (b: object) => (await req("/v1/plan/update", { key, ...b })).json();
    const shown = async () => {
      const item = (await (await req(`/v1/items/${encodeURIComponent(key)}`)).json()) as { title: string | null };
      const q = (await (await req("/v1/queue?days=60&from=2026-10-01")).json()) as {
        items: { key: string; title: string | null }[];
      };
      return [item.title, q.items.find((i) => i.key === key)?.title];
    };
    expect(await rename({ title: "  Turbines   at sunset " })).toMatchObject({
      title: "Turbines at sunset",
      approved: true,
    });
    expect(await shown()).toEqual(["Turbines at sunset", "Turbines at sunset"]);
    expect(await rename({ title: null })).toMatchObject({ title: null, approved: true });
    expect(await shown()).toEqual([null, null]);
    expect((await req("/v1/plan/update", { key, title: { en: "x" } })).status).toBe(400);
    await rename({ title: "x".repeat(90) });
    expect(await shown()).toEqual(["x".repeat(80), "x".repeat(80)]);
    await rename({ hold: false }); // a call without title leaves the name
    expect((await shown())[0]).toBe("x".repeat(80));

    igHappyPath(w);
    const e = await testEnv(env);
    for (let n = 0; n < 3; n++) await tick(e, { fetch: w.fetch, now: new Date(AT.getTime() + n * 5 * 60_000) });
    expect(await env.DB.prepare("SELECT source FROM posted WHERE item_key = ?1").bind(key).first()).toEqual({
      source: "scheduler",
    });
    expect(await rename({ title: "After posting" })).toMatchObject({ title: "After posting" });
  });

  it("a caption changed in the same call as the name still needs a new approval", async () => {
    const { key } = await seedReel(w);
    const r = (await (await req("/v1/plan/update", { key, title: "New name", caption: "Another caption" })).json()) as {
      note: string;
    };
    expect(r.note).toMatch(/approve again/);
    await tick(await testEnv(env), { fetch: w.fetch, now: AT });
    expect(await env.DB.prepare("SELECT state FROM jobs").first()).toEqual({ state: "refused" });
    expect(await env.DB.prepare("SELECT item_key FROM posted WHERE item_key = ?1").bind(key).first()).toBeNull();
  });

  it("an agent reads the Shorts comments back, with where each one stands", async () => {
    const list = async (q = "") => {
      const r = (await (await req(`/v1/shorts${q}`)).json()) as { comments: { video_id: string; state: string }[] };
      return r.comments;
    };
    const states = async (q = "") => (await list(q)).map((c) => [c.video_id, c.state]);
    for (const n of [1, 2, 3])
      await req("/v1/shorts", { video_id: `vidPUBLIC0${n}`, channel: "main", text: `Text ${n}`, label: `short${n}` });
    await env.DB.prepare(
      "INSERT INTO shorts_comments (video_id, channel, file, text, workspace_id) VALUES ('vidOTHERWS1', 'main', '', 'Theirs', 'w_other')",
    ).run();
    await approveShort("vidPUBLIC02", "Text 2");
    await req("/v1/shorts/commented", { video_id: "vidPUBLIC03", thread_id: "t3" });

    expect(await states()).toEqual([
      ["vidPUBLIC03", "posted"],
      ["vidPUBLIC02", "approved"],
      ["vidPUBLIC01", "waiting"],
    ]);
    expect(await list("?video_id=vidPUBLIC01")).toEqual([
      {
        video_id: "vidPUBLIC01",
        channel: "main",
        label: "short1",
        text: "Text 1",
        state: "waiting",
        why: "not approved: approve the comment in the app",
      },
    ]);
    expect(await states("?state=approved")).toEqual([["vidPUBLIC02", "approved"]]);
    expect(await states("?state=posted")).toEqual([["vidPUBLIC03", "posted"]]);
    expect((await req("/v1/shorts?state=nope")).status).toBe(400);
    expect(await list("?video_id=vidOTHERWS1")).toEqual([]);
    // a text changed after its approval waits again, as the scheduler sees it
    await env.DB.prepare("UPDATE shorts_comments SET text = 'Edited' WHERE video_id = 'vidPUBLIC02'").run();
    expect(await list("?state=waiting")).toMatchObject([
      { video_id: "vidPUBLIC02", text: "Edited", why: "the comment changed after approval: approve again" },
      { video_id: "vidPUBLIC01" },
    ]);
    const item = await req("/v1/items/comment%3AvidPUBLIC01");
    expect(item.status).toBe(400);
    expect(((await item.json()) as { error: string }).error).toContain("list_shorts_comments");
  });

  it("an agent sets the texts with plan_add and plan_update; they're what gets posted", async () => {
    const add = {
      kind: "post",
      account: "demo_travel",
      folder: "vlogs/CONTENT/20260823_LISBON",
      name: "posts/photo1_sea",
      date: "2026-11-01",
      time: "17:00",
      caption: "The sea at Lisbon\n\nBeen?",
      comment: "📍 Hamdeok",
      alt: "01\tBlue water",
    };
    expect(await (await req("/v1/plan", add)).json()).toEqual({
      key: "post:20260823_LISBON/photo1_sea",
      added: true,
      due: "2026-11-01 17:00 Asia/Seoul",
      due_at: "2026-11-01T08:00:00Z",
      texts: ["caption", "comment", "alt"],
    });
    let row = await env.DB.prepare(
      "SELECT caption, comment, comment2, alt, texts_by FROM plan_items WHERE item_key = 'post:20260823_LISBON/photo1_sea'",
    ).first();
    expect(row).toEqual({
      caption: "The sea at Lisbon\n\nBeen?",
      comment: "📍 Hamdeok",
      comment2: null,
      alt: "01\tBlue water",
      texts_by: "key:k_all",
    });

    const up = (await (
      await req("/v1/plan/update", { key: "post:20260823_LISBON/photo1_sea", comment2: "Music: Autumn Sky" })
    ).json()) as { texts: string[] };
    expect(up.texts).toEqual(["comment2"]);
    row = await env.DB.prepare(
      "SELECT caption, comment2 FROM plan_items WHERE item_key = 'post:20260823_LISBON/photo1_sea'",
    ).first();
    expect(row).toEqual({ caption: "The sea at Lisbon\n\nBeen?", comment2: "Music: Autumn Sky" }); // the others untouched

    const item = (await (await req("/v1/items/post%3A20260823_LISBON%2Fphoto1_sea")).json()) as Record<string, unknown>;
    expect(item).toMatchObject({
      caption: "The sea at Lisbon\n\nBeen?",
      comment: "📍 Hamdeok",
      comment2: "Music: Autumn Sky",
      alt: ["Blue water"],
    });

    const { key } = await seedReel(w);
    expect((await req("/v1/plan/update", { key, alt: "x" })).status).toBe(400); // a Reel has no alt texts
    expect((await req("/v1/plan/update", { key, caption: "x".repeat(2201) })).status).toBe(400);
    const noted = (await (await req("/v1/plan/update", { key, caption: "New words" })).json()) as { note: string };
    expect(noted.note).toMatch(/approve again/); // it was approved
    await env.DB.prepare(
      "INSERT INTO posted (item_key, account, published_at) VALUES (?1, 'demo_travel', unixepoch('2026-10-20 09:00'))",
    )
      .bind(key)
      .run();
    expect((await req("/v1/plan/update", { key, caption: "Too late" })).status).toBe(409);
  });

  it("a Shorts comment: its text from shorts_add (approved by the owner), or refused until an importer copies it", async () => {
    expect(
      await (
        await req("/v1/shorts", {
          video_id: "vidPUBLIC01",
          channel: "main",
          file: "channels/main/c1.comment.txt",
          text: "Full video: https://youtu.be/x",
        })
      ).json(),
    ).toEqual({ video_id: "vidPUBLIC01", added: true, note: expect.stringMatching(/owner approves/) });
    const r = (await (
      await req("/v1/shorts", { video_id: "vidPUBLIC02", channel: "main", file: "channels/main/c2.comment.txt" })
    ).json()) as { note: string };
    expect(r.note).toMatch(/bongsu texts set, or the app/);
    await approveShort("vidPUBLIC01", "Full video: https://youtu.be/x");
    w.ytPrivacy.set("vidPUBLIC01", "public").set("vidPUBLIC02", "public");
    await tick(await testEnv(env), { fetch: tracked, now: AT }, "shorts");
    expect(w.ytComments).toEqual([{ video: "vidPUBLIC01", text: "Full video: https://youtu.be/x" }]);
    const refused = await env.DB.prepare(
      "SELECT state, last_error FROM jobs WHERE item_key = 'comment:vidPUBLIC02'",
    ).first<{ state: string; last_error: string }>();
    expect(refused!.state).toBe("refused");
    expect(refused!.last_error).toMatch(
      /no comment text in the scheduler: add one in the app or with `bongsu texts set <key> --comment`/,
    );
    expect(hosts).not.toContain("gitlab.com");
  });
});
