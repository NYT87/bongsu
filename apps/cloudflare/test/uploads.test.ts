// A channel with more uploads than one page of YouTube's list (50): the stored list keeps what it has read, the
// calendar and the Videos page read further back when asked, and the sampler follows a video for its 90 days.
import { env } from "cloudflare:workers";
import { adminRoutes } from "@bongsu/api/dashboard/routes";
import { createSession } from "@bongsu/api/pwa/session";
import { findAccount } from "@bongsu/core/accounts";
import { calendar } from "@bongsu/core/calendar";
import { sampleMetrics } from "@bongsu/core/metrics";
import { channelUploads, extendUploads, olderThan, reaches, uploadsState } from "@bongsu/core/uploads";
import { beforeEach, describe, expect, it } from "vitest";
import { clearPlan, testEnv, World } from "./world";

const DAY = 86400_000;
// the routes use the real clock
const NOW = new Date();
const nowS = Math.floor(NOW.getTime() / 1000);
const id = (n: number) => `video-${String(n).padStart(5, "0")}`;
/** The channel's video number `n`, published `n` days ago. */
const video = (n: number) => ({
  id: id(n),
  title: `Video ${n}`,
  privacy: "public",
  publishedAt: new Date(NOW.getTime() - n * DAY - 3600_000).toISOString(),
  duration: "PT10M",
});
const month = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * DAY).toISOString().slice(0, 7);

let w: World;
let e: Awaited<ReturnType<typeof testEnv>>;
const main = async () =>
  (await findAccount(env.DB, "main", "default")) as NonNullable<Awaited<ReturnType<typeof findAccount>>>;
const ids = (list: { id: string }[]) => list.map((u) => u.id);
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => id(from + i));

beforeEach(async () => {
  await env.DB.batch(
    ["DELETE FROM post_metrics", "DELETE FROM settings WHERE key LIKE 'yt_%' OR key LIKE 'metrics_%'"].map((q) =>
      env.DB.prepare(q),
    ),
  );
  await clearPlan();
  e = await testEnv(env);
  // the world has one channel's uploads: only `main` reads them
  await env.DB.prepare("UPDATE accounts SET status = 'disabled' WHERE id = 'vlogs'").run();
  w = new World();
  w.ytUploads = Array.from({ length: 180 }, (_, n) => video(n));
});

describe("the stored list", () => {
  it("keeps the older videos when the latest page is read again, and drops one deleted among the latest", async () => {
    const ch = await main();
    expect(ids(await channelUploads(e, w.fetch, ch, true, nowS))).toEqual(range(0, 50));
    const r = await extendUploads(e, w.fetch, ch, { pages: 1 }, nowS);
    expect(ids(r.items)).toEqual(range(0, 100));
    expect(r.older).toBe(true);
    // two new videos, and number 3 deleted
    w.ytUploads = [
      { ...video(0), id: "new-b" },
      { ...video(0), id: "new-a" },
      ...w.ytUploads.filter((u) => u.id !== id(3)),
    ];
    const before = w.ytListCalls;
    const now = await channelUploads(e, w.fetch, ch, true, nowS);
    expect(w.ytListCalls - before).toBe(1);
    expect(ids(now)).toEqual(["new-b", "new-a", ...range(0, 100).filter((x) => x !== id(3))]);
    // and it goes on from where it was, with no gap
    const all = await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS);
    expect(ids(all.items)).toEqual(["new-b", "new-a", ...range(0, 180).filter((x) => x !== id(3))]);
    expect(all.older).toBe(false);
  });

  it("misses none after videos were deleted: the saved place is a position in a list that got shorter", async () => {
    const ch = await main();
    await channelUploads(e, w.fetch, ch, true, nowS);
    await extendUploads(e, w.fetch, ch, { pages: 1 }, nowS);
    w.ytUploads = w.ytUploads.filter((u) => ![id(3), id(7)].includes(u.id));
    await channelUploads(e, w.fetch, ch, true, nowS);
    // the known pages are passed over without using up the two asked for
    const r = await extendUploads(e, w.fetch, ch, { pages: 2, calls: 24 }, nowS);
    expect(r.items).toHaveLength(150);
    expect(ids(r.items)).toEqual(ids(w.ytUploads).slice(0, 150));
  });

  it("starts over when more than a page was uploaded since the last read: no silent gap", async () => {
    const ch = await main();
    await channelUploads(e, w.fetch, ch, true, nowS);
    w.ytUploads = [...Array.from({ length: 70 }, (_, n) => ({ ...video(0), id: `new-${n}` })), ...w.ytUploads];
    expect((await channelUploads(e, w.fetch, ch, true, nowS)).length).toBe(50);
    const all = await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS);
    expect(ids(all.items)).toEqual(ids(w.ytUploads));
  });

  it("goes on from the top when YouTube no longer takes the saved place", async () => {
    const ch = await main();
    await channelUploads(e, w.fetch, ch, true, nowS);
    await env.DB.prepare(
      "UPDATE settings SET value = replace(value, '\"50\"', '\"gone\"') WHERE key = 'yt_more:main'",
    ).run();
    await expect(extendUploads(e, w.fetch, ch, { pages: 1 }, nowS)).rejects.toThrow(/400/);
    const r = await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS);
    expect(ids(r.items)).toEqual(range(0, 180));
  });

  it("counts the videos YouTube leaves out of its pages, once the list is read to the end", async () => {
    const ch = await main();
    w.ytLeftOut = new Set([id(60), id(120), id(121)]);
    await channelUploads(e, w.fetch, ch, true, nowS);
    expect((await extendUploads(e, w.fetch, ch, { pages: 1 }, nowS)).missing).toBe(0); // the rest isn't read yet
    const all = await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS);
    expect(all).toMatchObject({ older: false, missing: 3 });
    expect(all.items).toHaveLength(177);
    // a new video and a deleted one change both counts, not what is missing
    w.ytUploads = [{ ...video(0), id: "new-a" }, ...w.ytUploads.filter((u) => u.id !== id(3))];
    await channelUploads(e, w.fetch, ch, true, nowS);
    expect(await uploadsState(e, ch)).toEqual({ older: false, missing: 3 });
  });

  it("finds the videos left out in the channel's lists of videos and of Shorts, once", async () => {
    const ch = await main();
    w.ytKindLists = true;
    w.ytUploads = w.ytUploads.map((u, n) => (n % 3 ? u : { ...u, duration: "PT10M" })); // a third are long
    w.ytLeftOut = new Set([id(60), id(120), id(121)]);
    await channelUploads(e, w.fetch, ch, true, nowS);
    const before = w.ytListCalls;
    const all = await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS);
    expect(all).toMatchObject({ older: false, missing: 0 });
    expect(ids(all.items)).toEqual(ids(w.ytUploads));
    expect(w.ytListCalls - before).toBe(3 + 2 + 3); // the rest of the uploads, then the videos and the Shorts
    const again = w.ytListCalls;
    await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS);
    expect(w.ytListCalls).toBe(again);
  });

  it("looks once for a total, when the lists don't have them either", async () => {
    const ch = await main();
    w.ytLeftOut = new Set([id(60)]);
    await channelUploads(e, w.fetch, ch, true, nowS);
    expect(await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS)).toMatchObject({ older: false, missing: 1 });
    const before = w.ytListCalls;
    expect((await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS)).missing).toBe(1);
    expect(w.ytListCalls).toBe(before); // not every hour
    // a new upload changes the total: it looks again, and finds it now
    w.ytKindLists = true;
    w.ytUploads = [{ ...video(0), id: "new-a" }, ...w.ytUploads];
    await channelUploads(e, w.fetch, ch, true, nowS);
    const r = await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS);
    expect(r.missing).toBe(0);
    expect(ids(r.items)).toEqual(ids(w.ytUploads));
  });

  it("counts none when every video is listed", async () => {
    const ch = await main();
    await channelUploads(e, w.fetch, ch, true, nowS);
    // a video uploaded since the latest page was read isn't one YouTube left out
    w.ytUploads = [{ ...video(0), id: "new-a" }, ...w.ytUploads];
    expect((await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS)).missing).toBe(0);
  });

  it("reads a list finished before the total was kept once more, to check it", async () => {
    const ch = await main();
    w.ytLeftOut = new Set([id(60)]);
    await channelUploads(e, w.fetch, ch, true, nowS);
    await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS);
    await env.DB.prepare("UPDATE settings SET value = ?1 WHERE key = 'yt_more:main'")
      .bind(JSON.stringify({ list: null, next: null, after: id(179) }))
      .run();
    expect(await uploadsState(e, ch)).toEqual({ older: true, missing: 0 });
    expect(await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS)).toMatchObject({ older: false, missing: 1 });
    const before = w.ytListCalls;
    await extendUploads(e, w.fetch, ch, { pages: 9 }, nowS);
    expect(w.ytListCalls).toBe(before); // once: a gap doesn't make it read again
  });

  it("compares lists by position, and dates by more than the last video", () => {
    const l = (...x: string[]) => x.map((i) => ({ id: i }));
    expect(olderThan(l("c", "b"), l("b", "a"))).toEqual(l("a"));
    expect(olderThan(l("c", "a"), l("b", "a"))).toEqual([]);
    expect(olderThan(l("z"), l("b", "a"))).toBeNull();
    const up = (when: string | null) => ({ id: "x", title: "", privacy: "public", short: false, when });
    const since = Date.parse("2026-03-01T00:00:00Z") / 1000;
    expect(reaches([up("2026-02-01T00:00:00Z")], since)).toBe(true);
    expect(reaches([up("2026-03-05T00:00:00Z"), up("2026-02-01T00:00:00Z")], since)).toBe(false);
    expect(reaches([up(null)], since)).toBe(false);
  });
});

describe("the calendar", () => {
  const ws = { id: "default", tz: "UTC" };
  const read = (m: string, older = true) => {
    const last = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate();
    return calendar(e, w.fetch, ws, `${m}-01`, `${m}-${last}`, { older });
  };

  it("shows a month older than the 50 latest, and reads it once", async () => {
    const m = month(120);
    const want = w.ytUploads.filter((u) => u.publishedAt.startsWith(m)).length;
    expect(want).toBeGreaterThan(20);
    const first = await read(m);
    expect(first.warnings).toEqual([]);
    expect(first.events).toHaveLength(want);
    const before = w.ytListCalls;
    expect((await read(m)).events).toHaveLength(want);
    expect(w.ytListCalls).toBe(before);
  });

  it("doesn't read further back for the scheduler's own runs", async () => {
    expect((await read(month(120), false)).events).toEqual([]);
    expect(w.ytListCalls).toBe(1);
  });

  it("says how far it got when one read isn't enough, and the next one goes on", async () => {
    w.ytUploads = Array.from({ length: 900 }, (_, n) => video(n));
    const m = month(800);
    const first = await read(m);
    expect(first.events).toEqual([]);
    expect(first.warnings).toEqual([expect.stringMatching(/^YouTube Main: read back to \d{4}-\d\d-\d\d so far/)]);
    const second = await read(m);
    expect(second.warnings).toEqual([]);
    expect(second.events.length).toBeGreaterThan(20);
  });

  it("says that videos are missing, for a month past the latest page", async () => {
    w.ytLeftOut = new Set([id(60), id(61)]);
    const m = month(175);
    expect((await read(m)).warnings).toEqual([
      "YouTube Main: 2 older videos are missing: YouTube left them out of its list",
    ]);
    expect((await read(month(0))).warnings).toEqual([]);
  });

  it("drops an old video deleted since, once its details are a day old", async () => {
    const m = month(120);
    const n = (await read(m)).events.length;
    w.ytUploads = w.ytUploads.filter((u) => u.id !== w.ytUploads.find((x) => x.publishedAt.startsWith(m))?.id);
    expect((await read(m)).events).toHaveLength(n);
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'yt_uploads:main'").first<{
      value: string;
    }>();
    const aged = (JSON.parse(row?.value ?? "[]") as { read: number }[]).map((u) => ({
      ...u,
      read: u.read - 2 * 86400,
    }));
    await env.DB.prepare("UPDATE settings SET value = ?1 WHERE key = 'yt_uploads:main'")
      .bind(JSON.stringify(aged))
      .run();
    const after = await read(m);
    expect(after.events).toHaveLength(n - 1);
    expect(after.warnings).toEqual([]); // deleted, not missing
  });
});

describe("the dashboard's Videos page", () => {
  it("loads 100 older videos at a time, until there are no more", async () => {
    const cookie = `bongsu_admin=${await createSession(env.DB, nowS, { app: "dashboard", userId: "owner" })}`;
    const get = async (q = "") => {
      const r = await adminRoutes(w.fetch).request(
        `https://bongsu.test/admin-api/videos${q}`,
        { headers: { Cookie: cookie } },
        e,
      );
      expect(r.status).toBe(200);
      const j = (await r.json()) as { channels: { id: string; videos: unknown[]; older: boolean }[] };
      const c = j.channels.find((x) => x.id === "main");
      return [c?.videos.length, c?.older];
    };
    expect(await get()).toEqual([50, true]);
    expect(await get("?older=main")).toEqual([150, true]);
    expect(await get("?older=main")).toEqual([180, false]);
    expect(await get()).toEqual([180, false]);
  });

  it("says when YouTube left videos out", async () => {
    w.ytLeftOut = new Set([id(60)]);
    const cookie = `bongsu_admin=${await createSession(env.DB, nowS, { app: "dashboard", userId: "owner" })}`;
    const warnings = async () => {
      const r = await adminRoutes(w.fetch).request(
        "https://bongsu.test/admin-api/videos?older=main",
        { headers: { Cookie: cookie } },
        e,
      );
      return ((await r.json()) as { warnings: string[] }).warnings;
    };
    expect(await warnings()).toEqual([]); // more to read first
    expect(await warnings()).toEqual(["YouTube Main: 1 older video is missing: YouTube left it out of its list"]);
  });
});

describe("the sampler", () => {
  it("goes back to 90 days over a few runs, one page a run, and no further", async () => {
    const run = (n: number) => sampleMetrics(e, { fetch: w.fetch, now: new Date(NOW.getTime() + n * 60_000) });
    const seen = new Set<string>();
    for (let n = 0; n < 6; n++) {
      const before = w.ytListCalls;
      for (const k of (await run(n)).sampled) seen.add(k);
      expect(w.ytListCalls - before).toBeLessThanOrEqual(2);
    }
    // the 50 latest, then one page more: its last ten are all older than 90 days
    expect(w.ytListCalls).toBe(2);
    expect(seen.has(`video:${id(89)}`)).toBe(true);
    expect(seen.has(`video:${id(91)}`)).toBe(false);
    // a channel's due videos are asked 50 at a time, whatever the backlog
    expect(Math.max(...w.ytStatCalls.map((c) => c.length))).toBe(50);
  });
});
