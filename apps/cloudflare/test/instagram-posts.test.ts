// The calendar shows an Instagram account's own posts, published by Bongsu or not (#235): read a month at a time, kept,
// and never twice for a post Bongsu published.
import { env } from "cloudflare:workers";
import { findAccount } from "@bongsu/core/accounts";
import { calendar } from "@bongsu/core/calendar";
import { instagramPosts } from "@bongsu/core/instagram-posts";
import { beforeEach, describe, expect, it } from "vitest";
import { clearPlan, connectGraph, planItem, testEnv, World } from "./world";

const USER = "17841400000000003"; // demo_cycling, through Instagram's own API
const post = (id: string, timestamp: string, more: object = {}) => ({
  id,
  media_type: "VIDEO",
  permalink: `https://www.instagram.com/reel/${id}/`,
  timestamp,
  caption: `Caption of ${id}\n\n#travel`,
  ...more,
});
const ws = { id: "default", tz: "UTC" };

let w: World;
let e: Awaited<ReturnType<typeof testEnv>>;
const read = async (o: object = { older: true }) => {
  const r = await calendar(e, w.fetch, ws, "2026-03-01", "2026-03-31", o);
  return { ...r, ig: r.events.filter((x) => x.platform === "instagram") };
};
const cycling = async () =>
  (await findAccount(env.DB, "demo_cycling", "default")) as NonNullable<Awaited<ReturnType<typeof findAccount>>>;

beforeEach(async () => {
  await env.DB.batch(
    ["DELETE FROM jobs", "DELETE FROM trial_posts", "DELETE FROM settings WHERE key LIKE 'ig_posts:%'"].map((q) =>
      env.DB.prepare(q),
    ),
  );
  await clearPlan();
  e = await testEnv(env);
  await connectGraph();
  w = new World();
});

describe("an Instagram account's own posts in the calendar", () => {
  it("shows each with its kind, caption line, time and link, and reads a month once", async () => {
    w.igPosts.set(USER, [
      post("C3", "2026-03-31T23:59:59+0000", {
        media_type: "CAROUSEL_ALBUM",
        permalink: "https://www.instagram.com/p/C3/",
      }),
      post("B2", "2026-03-10T09:00:00+0000", { media_type: "IMAGE", caption: undefined }),
      post("A1", "2026-03-01T00:00:00+0000"),
      post("Z0", "2026-02-28T23:59:59+0000"),
    ]);
    const r = await read();
    expect(r.warnings).toEqual([]);
    expect(r.ig.map((x) => [x.date, x.time, x.format, x.title, x.status, x.account])).toEqual([
      ["2026-03-01", "00:00", "video", "Caption of A1", "posted", "demo_cycling"],
      ["2026-03-10", "09:00", "image", "Photo", "posted", "demo_cycling"],
      ["2026-03-31", "23:59", "carousel", "Caption of C3", "posted", "demo_cycling"],
    ]);
    expect(r.ig[0]).toMatchObject({ label: "Reel", url: "https://www.instagram.com/reel/A1/" });
    expect(r.ig[0].key).toBeUndefined();
    const asked = w.igListCalls.length;
    expect((await read()).ig).toHaveLength(3);
    expect(w.igListCalls).toHaveLength(asked);
    // asked for, it reads again
    await read({ older: true, refresh: true });
    expect(w.igListCalls.length).toBeGreaterThan(asked);
  });

  it("the scheduler's own runs don't read Instagram", async () => {
    w.igPosts.set(USER, [post("A1", "2026-03-05T00:00:00+0000")]);
    expect((await read({})).ig).toEqual([]);
    expect(w.igListCalls).toEqual([]);
  });

  it("a post Bongsu published shows once, as its item, and its Trial Reel copy not at all", async () => {
    w.igPosts.set(USER, [
      post("trial", "2026-03-06T00:05:00+0000"),
      post("byId", "2026-03-06T00:00:00+0000"),
      post("byLink", "2026-03-05T00:00:00+0000"),
      post("other", "2026-03-04T00:00:00+0000"),
    ]);
    const add = async (name: string, at: string, mediaId: string | null, link: string | null) => {
      const key = await planItem({ folder: "x/CONTENT/20260301_PORTO", name, date: at, account: "demo_cycling" });
      await env.DB.prepare(
        "INSERT INTO posted (item_key, account, media_id, permalink, source, published_at) VALUES (?1, 'demo_cycling', ?2, ?3, 'manual', ?4)",
      )
        .bind(key, mediaId, link, Date.parse(`${at}T00:00:00Z`) / 1000)
        .run();
      return key;
    };
    const key = await add("short1_a", "2026-03-06", "byId", null);
    // recorded by hand, with the link only, in its other form
    await add("short2_b", "2026-03-05", null, "https://www.instagram.com/p/byLink/?x=1");
    await env.DB.prepare(
      "INSERT INTO trial_posts (item_key, account, media_id, permalink, published_at, at) VALUES (?1, 'demo_cycling', 'trial', NULL, ?2, ?2)",
    )
      .bind(key, Date.parse("2026-03-06T00:05:00Z") / 1000)
      .run();
    const { ig } = await read();
    expect(ig.map((x) => [x.title, !!x.key])).toEqual([
      ["Caption of other", false],
      ["short2_b", true],
      ["short1_a", true],
    ]);
  });

  it("without captions (Instagram refuses the field), a post is named by its kind", async () => {
    w.igPosts.set(USER, [post("A1", "2026-03-05T00:00:00+0000")]);
    w.igListRefuse = (fields) =>
      fields.includes("caption") ? "(#100) Tried accessing nonexisting field (caption)" : null;
    const r = await read();
    expect(r.warnings).toEqual([]);
    expect(r.ig.map((x) => x.title)).toEqual(["Reel"]);
  });

  it("an account that can't be read keeps what was read before, with a warning", async () => {
    w.igPosts.set(USER, [post("A1", "2026-03-05T00:00:00+0000")]);
    await read();
    w.igListRefuse = () => "Application request limit reached";
    const r = await read({ older: true, refresh: true });
    expect(r.ig.map((x) => x.title)).toEqual(["Caption of A1"]);
    expect(r.warnings.filter((x) => x.startsWith("Instagram @demo_cycling"))).toEqual([
      expect.stringMatching(/Application request limit reached/),
    ]);
  });

  it("works the same through Composio", async () => {
    const travel = (await findAccount(env.DB, "demo_travel", "default")) as Awaited<ReturnType<typeof cycling>>;
    w.igPosts.set(travel.externalId as string, [post("T1", "2026-03-05T00:00:00+0000")]);
    const r = await read();
    expect(r.ig.map((x) => [x.account, x.title])).toEqual([["demo_travel", "Caption of T1"]]);
  });

  it("follows the pages of a busy month", async () => {
    w.igPosts.set(
      USER,
      Array.from({ length: 130 }, (_, n) =>
        post(`n${n}`, new Date(Date.UTC(2026, 2, 30) - n * 3600_000).toISOString()),
      ),
    );
    expect((await read()).ig).toHaveLength(130);
  });

  it("reads the current month again after an hour, an ended one after a day, and no future one", async () => {
    const s = (iso: string) => Date.parse(iso) / 1000;
    const a = await cycling();
    const at = (from: string, to: string, now: string, left = 9) =>
      instagramPosts(e, w.fetch, a, s(from), s(to), { reads: { left } }, s(now));
    const march = ["2026-03-01T00:00:00Z", "2026-03-31T23:59:59Z"] as const;
    await at(...march, "2026-03-31T23:30:00Z");
    await at(...march, "2026-04-01T00:20:00Z"); // under an hour later
    expect(w.igListCalls).toHaveLength(1);
    await at(...march, "2026-04-01T00:40:00Z"); // over: the month's last half hour is read
    await at(...march, "2026-04-01T20:00:00Z");
    expect(w.igListCalls).toHaveLength(2);
    await at(...march, "2026-04-02T01:00:00Z");
    expect(w.igListCalls).toHaveLength(3);
    await at("2026-05-01T00:00:00Z", "2026-05-31T00:00:00Z", "2026-04-02T01:00:00Z");
    expect(w.igListCalls).toHaveLength(3);
    // no calls left for this request: it says so
    expect((await at("2026-01-01T00:00:00Z", "2026-01-31T00:00:00Z", "2026-04-02T01:00:00Z", 0)).error).toMatch(
      /not read yet/,
    );
  });
});
