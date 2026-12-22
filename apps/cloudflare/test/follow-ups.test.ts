// Follow-up drafts (#248): an account's rule proposes a draft from the stored samples, once per post, and never
// approves, schedules or publishes anything itself.
import { env } from "cloudflare:workers";
import { scheduleDraft } from "@bongsu/api/pwa/schedule";
import { setAccountSettings } from "@bongsu/core/accounts";
import { addApproval } from "@bongsu/core/data";
import { proposeFollowUps } from "@bongsu/core/follow-ups";
import { runUpkeep, UPKEEP_STEPS } from "@bongsu/core/schedules";
import { beforeEach, describe, expect, it } from "vitest";
import { clearPlan, testEnv, World } from "./world";

const T0 = new Date("2026-10-26T03:00:00Z");
const s = (h: number) => Math.floor(T0.getTime() / 1000) + h * 3600;
const NOW = new Date(T0.getTime() + 30 * 3600_000);

let w: World;
let e: Awaited<ReturnType<typeof testEnv>>;
const rule = (o: Record<string, unknown> = {}) => ({
  metric: "views",
  threshold: 10000,
  withinHours: 48,
  action: "repost",
  to: "demo_running",
  since: s(-1),
  ...o,
});
const run = (now = NOW) => proposeFollowUps(e, { fetch: w.fetch, now });
const drafts = () =>
  env.DB.prepare("SELECT * FROM drafts")
    .all<{
      id: string;
      kind: string;
      account: string;
      payload: string;
      source: string;
      created_by: string;
      status: string;
      workspace_id: string;
    }>()
    .then((r) => r.results);
const count = (t: string) =>
  env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`)
    .first<{ n: number }>()
    .then((r) => r?.n);

async function post(
  key: string,
  published: number,
  views: { at: number; views: number }[],
  o: { account?: string; mediaId?: string; ws?: string } = {},
) {
  const ws = o.ws ?? "default";
  const account = o.account ?? "demo_travel";
  await env.DB.prepare(
    "INSERT INTO posted (item_key, account, media_id, source, published_at, workspace_id) VALUES (?1, ?2, ?3, 'scheduler', ?4, ?5)",
  )
    .bind(key, account, o.mediaId ?? "m-1", published, ws)
    .run();
  await env.DB.prepare(
    "INSERT INTO plan_items (item_key, format, account, folder, name, caption, due_at, options, hold, sort, created_at, updated_at, workspace_id, title) VALUES (?1, 'video', ?2, 'inbox/A', 'a', 'the caption', ?3, '{}', 0, 1, 0, 0, ?4, 'inbox/A/a')",
  )
    .bind(key, account, published, ws)
    .run();
  for (const v of views)
    await env.DB.prepare(
      "INSERT INTO post_metrics (item_key, account, platform, media_id, taken_at, views, workspace_id) VALUES (?1, ?2, 'instagram', 'm-1', ?3, ?4, ?5)",
    )
      .bind(key, account, v.at, v.views, ws)
      .run();
  await addApproval(env.DB, {
    key,
    workspaceId: ws,
    account,
    dueAt: published,
    captionSha256: "x",
    commentSha256: null,
    comment2Sha256: null,
    altSha256: null,
    media: [{ store: "drive", id: "drive_1", checksum: "c" }],
    approvedAt: "2026-10-17T01:00:00Z",
    approvedBy: "owner@test",
    optionsSha256: null,
  });
}
const setRule = (followUp: unknown, id = "demo_travel") => setAccountSettings(env.DB, id, { followUp }, 0);

beforeEach(async () => {
  await clearPlan();
  await env.DB.batch(
    ["DELETE FROM post_metrics", "DELETE FROM drafts", "DELETE FROM jobs", "DELETE FROM media_cleanup"].map((q) =>
      env.DB.prepare(q),
    ),
  );
  e = await testEnv(env);
  w = new World();
});

describe("follow-up drafts", () => {
  it("drafts a repost once a post crosses its threshold in time, tells the owner, and approves nothing", async () => {
    await setRule(rule());
    await post("reel:A/a", s(0), [{ at: s(20), views: 12000 }]);
    const before = [await count("approvals"), await count("plan_items"), await count("jobs")];
    expect((await run()).proposed).toEqual(["reel:A/a"]);
    const [d] = await drafts();
    expect(d).toMatchObject({
      kind: "reel",
      account: "demo_running",
      source: "api",
      created_by: "follow-up",
      status: "draft",
      workspace_id: "default",
    });
    const p = JSON.parse(d.payload);
    expect(p.media).toEqual([{ store: "drive", id: "drive_1", checksum: "c" }]);
    expect(p.note).toContain("views reached 12000 within 48 h");
    expect(p.caption).toBe("the caption");
    expect(w.notifications).toHaveLength(1);
    // approval stays human: no approval, plan item or job was made, nothing was published
    expect([await count("approvals"), await count("plan_items"), await count("jobs")]).toEqual(before);
    expect(w.calls).toEqual([]);
    // a second run, even after the draft is refused, proposes nothing more
    await env.DB.prepare("UPDATE drafts SET status = 'refused'").run();
    expect((await run()).proposed).toEqual([]);
    expect(await count("drafts")).toBe(1);
  });

  it("ignores a threshold crossed only after the window, and posts from before the rule", async () => {
    await setRule(rule());
    await post("reel:A/late", s(0), [
      { at: s(20), views: 100 },
      { at: s(50), views: 50000 },
    ]);
    await post("reel:A/old", s(-5), [{ at: s(-4), views: 50000 }], { mediaId: "m-2" });
    expect((await run()).proposed).toEqual([]);
    expect(await drafts()).toEqual([]);
  });

  it("through the upkeep's metrics step", async () => {
    await setRule(rule());
    await post("reel:A/a", s(0), [{ at: s(20), views: 12000 }]);
    await runUpkeep(
      e,
      w.fetch,
      NOW,
      UPKEEP_STEPS.filter(([n]) => n === "metrics"),
    );
    expect(await count("drafts")).toBe(1);
  });

  it("a comment rule queues an unapproved Shorts comment on a YouTube channel", async () => {
    await setRule(rule({ action: "comment", to: undefined, text: "Thanks for watching!" }), "main");
    await env.DB.prepare(
      "INSERT INTO posted (item_key, account, media_id, source, published_at) VALUES ('reel:A/v', 'main', 'abcdefghijk', 'scheduler', ?1)",
    )
      .bind(s(0))
      .run();
    await env.DB.prepare(
      "INSERT INTO post_metrics (item_key, account, platform, media_id, taken_at, views) VALUES ('reel:A/v', 'main', 'youtube', 'abcdefghijk', ?1, 20000)",
    )
      .bind(s(10))
      .run();
    expect((await run()).proposed).toEqual(["reel:A/v"]);
    const c = await env.DB.prepare("SELECT video_id, channel, text FROM shorts_comments").first();
    expect(c).toEqual({ video_id: "abcdefghijk", channel: "main", text: "Thanks for watching!" });
    expect(await count("approvals")).toBe(0);
    expect(await count("shorts_commented")).toBe(0);
  });

  it("proposes no comment for a video already in the Shorts list", async () => {
    await setRule(rule({ action: "comment", to: undefined, text: "Thanks for watching!" }), "main");
    await env.DB.prepare(
      "INSERT INTO posted (item_key, account, media_id, source, published_at) VALUES ('reel:A/v', 'main', 'abcdefghijk', 'scheduler', ?1)",
    )
      .bind(s(0))
      .run();
    await env.DB.prepare(
      "INSERT INTO post_metrics (item_key, account, platform, media_id, taken_at, views) VALUES ('reel:A/v', 'main', 'youtube', 'abcdefghijk', ?1, 20000)",
    )
      .bind(s(10))
      .run();
    await env.DB.prepare(
      "INSERT INTO shorts_comments (video_id, channel, file, label, sort, text, created_at) VALUES ('abcdefghijk', 'main', '', 'x', 1, 'old', 0)",
    ).run();
    expect((await run()).proposed).toEqual([]);
    expect(w.notifications).toHaveLength(0);
    expect((await env.DB.prepare("SELECT text FROM shorts_comments").first())?.text).toBe("old");
  });

  it("a proposed repost can be scheduled for the target account, and waits for approval", async () => {
    await setRule(rule());
    await post("reel:A/a", s(0), [{ at: s(20), views: 12000 }]);
    const vid = w.drivePut("UPLOADS/inbox/A/a.mp4", { md5: "x", mimeType: "video/mp4" });
    await env.DB.prepare("UPDATE approvals SET media = ?1")
      .bind(JSON.stringify([{ store: "drive", id: vid, checksum: "c" }]))
      .run();
    await run();
    const [d] = await drafts();
    const r = await scheduleDraft(
      e,
      w.fetch,
      d.id,
      { date: "2026-11-30", time: "10:00", caption: "the caption" },
      Math.floor(NOW.getTime() / 1000),
      "UTC",
      "default",
      "owner@test",
    );
    expect(r.keys).toHaveLength(1);
    expect(r.key).not.toBe("reel:A/a");
    const item = await env.DB.prepare("SELECT account FROM plan_items WHERE item_key = ?1").bind(r.key).first();
    expect(item?.account).toBe("demo_running");
    const ap = await env.DB.prepare("SELECT COUNT(*) AS n FROM approvals WHERE item_key = ?1").bind(r.key).first();
    expect(ap?.n).toBe(0);
  });

  it("leaves out media that is not in a Drive store, even before the move", async () => {
    await setRule(rule());
    await post("reel:A/a", s(0), [{ at: s(20), views: 12000 }]);
    await env.DB.prepare("UPDATE approvals SET media = ?1")
      .bind(JSON.stringify([{ store: "s3", id: "k", checksum: "c" }]))
      .run();
    await run();
    const p = JSON.parse((await drafts())[0].payload);
    expect(p.media).toEqual([]);
    expect(p.note).toContain("_posted/");
    // as the note and the docs say, such a draft can't be scheduled
    await expect(
      scheduleDraft(
        e,
        w.fetch,
        (await drafts())[0].id,
        { date: "2026-11-30", time: "10:00" },
        Math.floor(NOW.getTime() / 1000),
        "UTC",
        "default",
        "owner@test",
      ),
    ).rejects.toThrow("no media files");
  });

  it("proposes no photo for a YouTube channel, nor a video with its extra files for Instagram", async () => {
    await setRule(rule({ to: "main" }));
    await post("reel:A/a", s(0), [{ at: s(20), views: 12000 }]);
    await env.DB.prepare("UPDATE plan_items SET format = 'photo'").run();
    expect((await run()).proposed).toEqual([]);
    await env.DB.prepare("DELETE FROM settings WHERE key LIKE 'followup:%'").run();
    await setRule(rule());
    await env.DB.prepare("UPDATE plan_items SET format = 'video'").run();
    await env.DB.prepare("UPDATE approvals SET media = ?1")
      .bind(
        JSON.stringify([
          { store: "drive", id: "v", checksum: "c" },
          { store: "drive", id: "t", checksum: "c" },
        ]),
      )
      .run();
    expect((await run()).proposed).toEqual([]);
    expect(await drafts()).toEqual([]);
  });

  it("ignores samples taken before publication", async () => {
    await setRule(rule());
    await post("reel:A/a", s(0), [{ at: s(-5), views: 12000 }]);
    expect((await run()).proposed).toEqual([]);
  });

  it("reads a single-video post with no plan format as a video from its job", async () => {
    await setRule(rule({ to: "main" }));
    await post("reel:A/a", s(0), [{ at: s(20), views: 12000 }]);
    await env.DB.prepare("UPDATE plan_items SET format = NULL").run();
    await env.DB.prepare(
      "INSERT INTO jobs (item_key, kind, account, due_at, state, dry_run, payload, created_at, updated_at, workspace_id) VALUES ('reel:A/a', 'image', 'a-connection-ref', 0, 'done', 0, '{\"reel\":true}', 0, 0, 'default')",
    ).run();
    expect((await run()).proposed).toEqual(["reel:A/a"]);
  });

  it("still tells the owner of the drafts made when one can't be written, and proposes that one later", async () => {
    await setRule(rule());
    await post("reel:A/a", s(0), [{ at: s(20), views: 12000 }]);
    await post("reel:A/b", s(0), [{ at: s(20), views: 12000 }]);
    await env.DB.prepare(
      "CREATE TRIGGER no_b BEFORE INSERT ON drafts WHEN NEW.payload LIKE '%short b%' BEGIN SELECT RAISE(ABORT, 'refused'); END",
    ).run();
    try {
      await env.DB.prepare("UPDATE plan_items SET title = 'short b' WHERE item_key = 'reel:A/b'").run();
      await expect(run()).rejects.toThrow("refused");
    } finally {
      await env.DB.prepare("DROP TRIGGER no_b").run();
    }
    expect(await count("drafts")).toBe(1);
    expect(w.notifications).toHaveLength(1);
    expect((await run()).proposed).toEqual(["reel:A/b"]);
  });

  it("proposes a few per run and the rest in the next, and nothing for a post without an approval", async () => {
    await setRule(rule());
    for (let i = 0; i < 6; i++) await post(`reel:A/${i}`, s(0), [{ at: s(20), views: 12000 }]);
    expect((await run()).proposed).toHaveLength(5);
    await env.DB.prepare("DELETE FROM approvals").run();
    expect((await run()).proposed).toEqual([]);
    expect(await count("drafts")).toBe(5);
  });

  it("keeps the account suffix of a long name, and names an imported post after its draft", async () => {
    await setRule(rule());
    await post("reel:A/a", s(0), [{ at: s(20), views: 12000 }]);
    await env.DB.prepare("UPDATE plan_items SET name = ?1").bind("n".repeat(80)).run();
    await run();
    const long = JSON.parse((await drafts())[0].payload);
    expect(long.name).toHaveLength(80);
    expect(long.name.endsWith(".demo_running")).toBe(true);
    await env.DB.prepare("DELETE FROM drafts").run();
    await env.DB.prepare("DELETE FROM settings WHERE key LIKE 'followup:%'").run();
    await env.DB.prepare("DELETE FROM plan_items").run();
    await run();
    const bare = JSON.parse((await drafts())[0].payload);
    expect(bare.folder).toBeUndefined();
    expect(bare.name).toMatch(/^d_\w+\.demo_running$/);
  });

  it("spends no step calls but the notification", async () => {
    await setRule(rule());
    const used: string[] = [];
    const counted: typeof fetch = (i, init) => {
      used.push(String(i));
      return w.fetch(i, init);
    };
    await proposeFollowUps(e, { fetch: counted, now: NOW });
    expect(used).toEqual([]);
  });
});
