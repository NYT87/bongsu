// Phase 13: Trial Reels. A Reel whose switch is on (its own, else its account's default; on for demo_running, the
// only account where trials are possible) gets a trial copy right after it.
import { env } from "cloudflare:workers";
import { appRoutes } from "@bongsu/api/pwa/routes";
import type { Verifiers } from "@bongsu/api/pwa/webauthn";
import { pollComments } from "@bongsu/core/comments";
import type { Env } from "@bongsu/core/env";
import { sha256Hex } from "@bongsu/core/formats/approved";
import { postResults } from "@bongsu/core/results";
import { mayBeLive, tick } from "@bongsu/core/tick";
import { beforeEach, describe, expect, it } from "vitest";
import { clearPlan, copyText, igHappyPath, postedRows, seedReel, testEnv, World } from "./world";

const AT = new Date("2026-10-20T09:32:00Z"); // 18:32 KST
const later = (min: number) => new Date(AT.getTime() + min * 60_000);
const MELLAMO = "17841400000000002";

interface Job {
  item_key: string;
  state: string;
  last_error: string | null;
  container_id: string | null;
  payload: string;
}
const jobs = async () => (await env.DB.prepare("SELECT * FROM jobs ORDER BY id").all<Job>()).results;

let w: World;
let e: Env;
beforeEach(async () => {
  await env.DB.batch(
    [
      "jobs",
      "audit",
      "locks",
      "trial_posts",
      "account_settings",
      "post_results",
      "comments",
      "comment_polls",
      "passkeys",
      "sessions",
      "challenges",
      "setup_codes",
    ].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
  await clearPlan();
  w = new World();
  e = await testEnv(env);
  igHappyPath(w);
  let n = 0;
  w.composio.INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH = () => ({ id: `media-${++n}` });
});

/** Ticks five minutes apart, from AT. */
async function run(ticks: number, from = 0) {
  for (let i = 0; i < ticks; i++) await tick(e, { fetch: w.fetch, now: later(from + 5 * i) });
}

describe("Trial Reels", () => {
  it("after a Reel on an account with Trial Reels on by default, its trial copy goes out with trial_params, the same caption and comments", async () => {
    const { key } = await seedReel(w, { account: "demo_running", comment2: "Second" });
    await run(3); // container → publish → comments, done; the trial job is queued
    let js = await jobs();
    expect(js.map((j) => [j.item_key, j.state])).toEqual([
      [key, "done"],
      [`trial:${key}`, "pending"],
    ]);
    expect(w.raw).toEqual([]);

    await run(3, 15); // trial container (raw) → publish → comments, done
    js = await jobs();
    expect(js[1].state).toBe("done");
    expect(w.raw).toHaveLength(1);
    expect(w.raw[0]).toMatchObject({
      user: MELLAMO,
      method: "POST",
      url: `https://graph.instagram.com/v23.0/${MELLAMO}/media`,
      body: {
        media_type: "REELS",
        caption: "A caption\n\nWhere next?\n\n#travel",
        location_id: "111",
        trial_params: { graduation_strategy: "SS_PERFORMANCE" },
      },
    });
    expect(String(w.raw[0].body!.video_url)).toMatch(/^https:\/\/scheduler\.test\//);
    const comments = w.calls.filter((c) => c.slug === "INSTAGRAM_POST_IG_MEDIA_COMMENTS");
    expect(comments.map((c) => c.args.ig_media_id)).toEqual(["media-1", "media-1", "media-2", "media-2"]);
    expect(
      await env.DB.prepare("SELECT item_key, account, media_id FROM trial_posts")
        .all()
        .then((r) => r.results),
    ).toEqual([{ item_key: key, account: "demo_running", media_id: "media-2" }]);
    expect(await postedRows()).toHaveLength(1); // the regular Reel only: the mirror and the Drive cleanup never see the copy
    expect(w.notifications.at(-1)!.title).toBe(`published Trial Reel ${key}`);
  });

  it("an account where trials aren't possible gets no trial copy", async () => {
    await seedReel(w); // demo_travel
    await run(5);
    expect((await jobs()).map((j) => j.item_key)).toEqual(["reel:20260823_LISBON/short1_x"]);
    expect(w.raw).toEqual([]);
  });

  it("a refused raw call (Instagram's message) fails the trial copy only, after its retries", async () => {
    const { key } = await seedReel(w, { account: "demo_running" });
    w.workbench = () => ({
      data: {
        result_type: "completed",
        status: 400,
        data: {
          error: {
            message: "Application does not have permission",
            error_user_msg:
              "The instagram account does not meet the trial reel follower requirement to create trial reels.",
          },
        },
      },
    });
    await run(6);
    const js = await jobs();
    expect(js[0].state).toBe("done");
    expect(js[1]).toMatchObject({ item_key: `trial:${key}`, state: "failed" });
    expect(js[1].last_error).toMatch(/follower requirement/);
    expect(await postedRows()).toHaveLength(1);
  });

  it("a trial copy drops its location only when Instagram refuses the place (Graph's own text, not the translated one)", async () => {
    await seedReel(w, { account: "demo_running" });
    const refusal = {
      data: {
        result_type: "completed",
        status: 400,
        data: {
          error: {
            message: "Param location_id is not a valid location page ID",
            error_user_msg: "위치가 올바르지 않습니다",
          },
        },
      },
    };
    w.workbench = (spec) => (spec.body?.location_id ? refusal : { data: { id: `trial-container-${w.raw.length}` } });
    await run(3);
    await run(1, 15); // the trial container
    expect(w.raw.map((r) => r.body?.location_id ?? null)).toEqual(["111", null]);
  });

  it("a trial copy keeps its location on another error, and retries with it", async () => {
    await seedReel(w, { account: "demo_running" });
    let limited = false;
    w.workbench = (spec) => {
      if (spec.body?.location_id && !limited) {
        limited = true;
        return {
          data: {
            result_type: "completed",
            status: 400,
            data: { error: { message: "(#4) Application request limit reached", code: 4 } },
          },
        };
      }
      return { data: { id: `trial-container-${w.raw.length}` } };
    };
    await run(3);
    await run(2, 15); // the limited call, then the retry a run later
    expect(w.raw.map((r) => r.body?.location_id ?? null)).toEqual(["111", "111"]);
    expect((await jobs())[1].state).not.toBe("failed");
  });

  it("the trial copy refuses a caption changed since approval, and a wrong default account", async () => {
    const { key } = await seedReel(w, { account: "demo_running" });
    await run(3);
    await copyText("channels/vlogs/CONTENT/20260823_LISBON/shorts/instagram/short1_x.txt", "Edited\n");
    await run(1, 15);
    expect((await jobs())[1]).toMatchObject({
      state: "refused",
      last_error: "trial copy: the caption changed after approval",
    });
    expect(w.raw).toEqual([]);

    await env.DB.prepare("DELETE FROM jobs WHERE item_key = ?1").bind(`trial:${key}`).run();
    await copyText(
      "channels/vlogs/CONTENT/20260823_LISBON/shorts/instagram/short1_x.txt",
      "A caption\n\nWhere next?\n\n#travel\n",
    );
    await env.DB.prepare(
      "INSERT INTO jobs (item_key, kind, account, due_at, state, dry_run, payload, created_at, updated_at) SELECT 'trial:' || item_key, 'reel', account, ?1, 'pending', 0, json_set(json_remove(payload, '$.mediaId', '$.commented', '$.commented2'), '$.trial', json('true')), ?1, ?1 FROM jobs WHERE item_key = ?2",
    )
      .bind(Math.floor(later(20).getTime() / 1000), key)
      .run();
    w.workbench = () => ({ error: "Composio's default Instagram account is not 17841400000000002: {'id': '1'}" });
    await run(1, 20);
    expect((await jobs())[1].last_error).toMatch(/default Instagram account is not/);
  });

  it("the trial copy follows the plan's changes since the Reel: a hold, a new time, a disabled account", async () => {
    const { key } = await seedReel(w, { account: "demo_running" });
    await run(3);
    const trial = async () => (await jobs())[1];
    const reset = async () => {
      await env.DB.prepare("UPDATE plan_items SET hold = 0 WHERE item_key = ?1").bind(key).run();
      await env.DB.prepare("UPDATE jobs SET state = 'pending', last_error = NULL WHERE item_key = ?1")
        .bind(`trial:${key}`)
        .run();
    };
    await env.DB.prepare("UPDATE plan_items SET hold = 1 WHERE item_key = ?1").bind(key).run();
    await run(1, 15);
    expect((await trial()).state).toBe("refused");
    expect((await trial()).last_error).toMatch(/on hold/);

    await reset();
    await env.DB.prepare("UPDATE plan_items SET due_at = due_at + 3600 WHERE item_key = ?1").bind(key).run();
    await run(1, 20);
    expect((await trial()).last_error).toMatch(/rescheduled/);

    await reset();
    await env.DB.prepare("UPDATE plan_items SET due_at = due_at - 3600 WHERE item_key = ?1").bind(key).run();
    await env.DB.prepare("UPDATE accounts SET status = 'disabled' WHERE id = 'demo_running'").run();
    await run(1, 25);
    expect((await trial()).last_error).toMatch(/disabled/);
    await env.DB.prepare("UPDATE accounts SET status = 'active' WHERE id = 'demo_running'").run();
    expect(w.raw).toEqual([]);
  });

  it("a trial copy whose Reel was put on hold after its container was made is not published", async () => {
    const { key } = await seedReel(w, { account: "demo_running" });
    await run(3);
    await run(1, 15); // the trial container
    expect(w.raw).toHaveLength(1);
    await env.DB.prepare("UPDATE plan_items SET hold = 1 WHERE item_key = ?1").bind(key).run();
    await run(3, 20);
    expect(await env.DB.prepare("SELECT 1 FROM trial_posts").first()).toBeNull();
    expect((await jobs())[1].state).not.toBe("published");
  });

  it("24 h results: the copy is compared with its regular Reel and kept out of the account's median", async () => {
    const { key } = await seedReel(w, { account: "demo_running" });
    await run(6);
    w.composio.INSTAGRAM_GET_IG_MEDIA_INSIGHTS = (a) => ({
      data: [{ name: "views", values: [{ value: a.ig_media_id === "media-1" ? 100 : 250 }] }],
    });
    await postResults(e, { fetch: w.fetch, now: later(60 * 25) });
    await postResults(e, { fetch: w.fetch, now: later(60 * 25 + 15) });
    const rows = (await env.DB.prepare("SELECT item_key, median_views FROM post_results ORDER BY item_key").all())
      .results;
    expect(rows).toEqual([
      { item_key: key, median_views: null },
      { item_key: `trial:${key}`, median_views: 100 },
    ]);
    expect(w.notifications.some((n) => n.body.includes("Trial: ") && n.body.includes("(2.5× the regular Reel)"))).toBe(
      true,
    );

    w.composio.INSTAGRAM_GET_IG_MEDIA_COMMENTS = () => ({ data: [] });
    await pollComments(e, { fetch: w.fetch, now: later(60) });
    expect((await env.DB.prepare("SELECT media_id FROM comment_polls ORDER BY media_id").all()).results).toEqual([
      { media_id: "media-1" },
      { media_id: "media-2" },
    ]);
  });

  it("the item page shows the trial copy: planned before, then its link and state", async () => {
    const call = await signedIn();
    const { key } = await seedReel(w, { account: "demo_running" });
    const before = (await (await call(`/app-api/item?key=${encodeURIComponent(key)}`)).json()) as {
      trial: { state: string; on: boolean; explicit: boolean } | null;
    };
    expect(before.trial).toMatchObject({ state: "planned", on: true, explicit: false });
    await run(6);
    const after = (await (await call(`/app-api/item?key=${encodeURIComponent(key)}`)).json()) as {
      trial: { state: string; permalink: string };
    };
    expect(after.trial).toMatchObject({ state: "published", permalink: "https://www.instagram.com/reel/media-2/" });

    const { key: other } = await seedReel(w, { base: "short2_y", date: "2026-10-21" }); // demo_travel
    expect(
      ((await (await call(`/app-api/item?key=${encodeURIComponent(other)}`)).json()) as { trial: unknown }).trial,
    ).toBeNull();
  });

  it("a Trial Reels choice is refused on an item that isn't a Reel", async () => {
    const call = await signedIn();
    const { key } = await seedReel(w, { account: "demo_running", approve: false });
    await env.DB.prepare("UPDATE plan_items SET format = 'image' WHERE item_key = ?1").bind(key).run();
    const r = await call("/app-api/item/trial", { method: "POST", body: JSON.stringify({ key, mode: "trial" }) });
    expect(r.status).toBe(409);
  });

  it("each Reel's switch beats the account's default, both ways", async () => {
    const call = await signedIn();
    const post = (path: string, b: unknown) => call(path, { method: "POST", body: JSON.stringify(b) });
    const { key } = await seedReel(w, { account: "demo_running" });
    const off = (await (await post("/app-api/item/trial", { key, mode: "regular" })).json()) as {
      on: boolean;
      mode: string;
      explicit: boolean;
      byDefault: string;
    };
    expect(off).toMatchObject({ on: false, mode: "regular", explicit: true, byDefault: "both" });
    expect((await post("/app-api/item/trial", { key, mode: "bogus" })).status).toBe(400);
    await run(6);
    expect((await jobs()).map((j) => j.item_key)).toEqual([key]); // no trial copy
    expect((await post("/app-api/item/trial", { key, mode: "both" })).status).toBe(409); // published: too late
    const travel = await seedReel(w, { base: "short3_z", date: "2026-10-22" }); // demo_travel: no Trial Reels
    expect((await post("/app-api/item/trial", { key: travel.key, mode: "trial" })).status).toBe(409);
    expect((await post("/app-api/item/trial", { key: travel.key, mode: "regular" })).status).toBe(200);

    await env.DB.batch(
      ["DELETE FROM jobs", "DELETE FROM posted", "DELETE FROM plan_items"].map((q) => env.DB.prepare(q)),
    );
    // The account's default, off (set in the dashboard's Accounts page)
    await env.DB.prepare(
      `UPDATE accounts SET settings = json_set(settings, '$.trialReels', json('false')) WHERE handle = 'demo_running'`,
    ).run();
    const { key: k2 } = await seedReel(w, {
      account: "demo_running",
      base: "short2_y",
      date: "2026-10-20",
      time: "19:00",
    });
    expect(
      ((await (await call(`/app-api/item?key=${encodeURIComponent(k2)}`)).json()) as { trial: { on: boolean } }).trial
        .on,
    ).toBe(false);
    const offDefault = (await (await post("/app-api/item/trial", { key: k2, mode: "both" })).json()) as {
      byDefault: string;
    };
    expect(offDefault.byDefault).toBe("regular");
    await run(6, 30); // 19:02 onwards
    expect((await jobs()).map((j) => [j.item_key, j.state])).toEqual([
      [k2, "done"],
      [`trial:${k2}`, "done"],
    ]);
    const back = (await (await post("/app-api/item/trial", { key: "reel:nope/x", mode: null })).json()) as {
      error: string;
    };
    expect(back.error).toMatch(/isn't planned/);
  });

  /** The Reel waits on Instagram once, and its publishing call's answer is lost once (published on the retry): the
   *  two ways its payload picks up run state (pollingSince, publishing) before the trial copy is queued. */
  async function reelWithRetriedPublish() {
    const { key } = await seedReel(w, { account: "demo_running" });
    igHappyPath(w, ["IN_PROGRESS", "FINISHED"]);
    let n = 0,
      lost = false;
    w.composio.INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH = () => {
      if (!lost) {
        lost = true;
        throw new Error("Request timed out");
      }
      return { id: `media-${++n}` };
    };
    await run(5); // container → a poll → the lost answer → published on the retry → comments, done
    expect((await jobs())[0]).toMatchObject({ item_key: key, state: "done" });
    return key;
  }

  it("the trial copy starts fresh: none of its Reel's publishing state comes with it", async () => {
    const key = await reelWithRetriedPublish();
    const trial = (await jobs()).find((j) => j.item_key === `trial:${key}`);
    expect(trial?.state).toBe("pending");
    const p = JSON.parse(trial!.payload);
    for (const field of ["publishing", "step", "pollingSince", "notBefore", "onHold", "mediaId", "permalink"])
      expect(p, field).not.toHaveProperty(field);
    expect(mayBeLive({ media_id: null }, p)).toBe(false);
    expect(p).toMatchObject({ trial: true, username: "demo_running" }); // what describes the post stays
  });

  it("its item removed once the copy has its container: refused with the plain notice, not 'may already be public'", async () => {
    const key = await reelWithRetriedPublish();
    await run(1, 25); // the trial copy's container
    expect((await jobs()).find((j) => j.item_key === `trial:${key}`)?.state).toBe("container_created");
    await env.DB.prepare("DELETE FROM plan_items WHERE item_key = ?1").bind(key).run();
    w.notifications.length = 0;
    await run(1, 30);
    expect((await jobs()).find((j) => j.item_key === `trial:${key}`)).toMatchObject({
      state: "refused",
      last_error: "removed from the plan",
    });
    const notes = w.notifications.filter((x) => x.title.includes("refused"));
    expect(notes).toHaveLength(1);
    expect(notes[0].body).not.toMatch(/may already be public/);
  });

  it("a stored `trial: true` on an account without Trial Reels still approves and posts, with no copy", async () => {
    const call = await signedIn();
    const post = async (path: string, b: unknown) =>
      (await call(path, { method: "POST", body: JSON.stringify(b) })).json() as Promise<Record<string, unknown>>;
    const { key, folder, base } = await seedReel(w, { approve: false }); // demo_travel
    w.drivePut(`UPLOADS/${folder}/exports/shorts/instagram/${base}.mp4`, {
      md5: "a".repeat(32),
      mimeType: "video/mp4",
    });
    await env.DB.prepare(
      "UPDATE plan_items SET options = json_set(options, '$.trial', json('true')) WHERE item_key = ?1",
    )
      .bind(key)
      .run();
    const o = await post("/app-api/approve/options", { key });
    expect(
      await post("/app-api/approve/verify", { challengeId: o.challengeId, response: { id: "cred1" } }),
    ).toMatchObject({ approved: true });
    await run(6);
    expect((await jobs()).map((j) => [j.item_key, j.state])).toEqual([[key, "done"]]);
    expect(w.raw).toEqual([]);
  });

  it("a Trial-only choice on an account without Trial Reels blocks approval, and the page can undo it", async () => {
    const call = await signedIn();
    const post = (path: string, b: unknown) => call(path, { method: "POST", body: JSON.stringify(b) });
    const { key, folder, base } = await seedReel(w, { approve: false });
    w.drivePut(`UPLOADS/${folder}/exports/shorts/instagram/${base}.mp4`, {
      md5: "a".repeat(32),
      mimeType: "video/mp4",
    });
    await env.DB.prepare("UPDATE plan_items SET options = json_set(options, '$.trial', 'trial') WHERE item_key = ?1")
      .bind(key)
      .run();
    const o = await post("/app-api/approve/options", { key });
    expect(o.status).toBe(409);
    expect(JSON.stringify(await o.json())).toMatch(/Trial Reels aren't possible/);
    const item = (await (await call(`/app-api/item?key=${encodeURIComponent(key)}`)).json()) as {
      trial: { mode: string } | null;
    };
    expect(item.trial).toMatchObject({ mode: "trial" });
    expect((await post("/app-api/item/trial", { key, mode: null })).status).toBe(200);
    expect((await post("/app-api/approve/options", { key })).status).toBe(200);
  });

  it("the old `{ on }` body still sets the switch", async () => {
    const call = await signedIn();
    const { key } = await seedReel(w, { account: "demo_running", approve: false });
    const r = (await (
      await call("/app-api/item/trial", { method: "POST", body: JSON.stringify({ key, on: false }) })
    ).json()) as { mode: string };
    expect(r.mode).toBe("regular");
  });

  it("switched on after approval: the Reel goes out, the copy nobody approved doesn't (#93)", async () => {
    const call = await signedIn();
    const post = async (path: string, b: unknown) =>
      (await call(path, { method: "POST", body: JSON.stringify(b) })).json() as Promise<Record<string, unknown>>;
    const approved = async (key: string) =>
      ((await (await call(`/app-api/item?key=${encodeURIComponent(key)}`)).json()) as { approved: unknown }).approved;
    const { key, folder, base } = await seedReel(w, { account: "demo_running", approve: false });
    w.drivePut(`UPLOADS/${folder}/exports/shorts/instagram/${base}.mp4`, {
      md5: "a".repeat(32),
      mimeType: "video/mp4",
    });
    await post("/app-api/item/trial", { key, mode: "regular" });
    const o = await post("/app-api/approve/options", { key });
    expect(
      await post("/app-api/approve/verify", { challengeId: o.challengeId, response: { id: "cred1" } }),
    ).toMatchObject({ approved: true });
    expect(await approved(key)).toMatchObject({ matches: true });

    await post("/app-api/item/trial", { key, mode: "both" });
    expect(await approved(key)).toMatchObject({ matches: false }); // the app asks for a new approval
    await run(6);
    expect((await jobs()).map((j) => [j.item_key, j.state])).toEqual([[key, "done"]]);
    expect(w.raw).toEqual([]);
  });

  /** A Reel approved in the app with the Trial Reels choice `mode`, then `after` runs before the tick. */
  async function approvedWith(mode: string | null) {
    const call = await signedIn();
    const post = async (path: string, b: unknown) =>
      (await call(path, { method: "POST", body: JSON.stringify(b) })).json() as Promise<Record<string, unknown>>;
    const seeded = await seedReel(w, { account: "demo_running", approve: false });
    w.drivePut(`UPLOADS/${seeded.folder}/exports/shorts/instagram/${seeded.base}.mp4`, {
      md5: "a".repeat(32),
      mimeType: "video/mp4",
    });
    if (mode) await post("/app-api/item/trial", { key: seeded.key, mode });
    const o = await post("/app-api/approve/options", { key: seeded.key });
    expect(
      await post("/app-api/approve/verify", { challengeId: o.challengeId, response: { id: "cred1" } }),
    ).toMatchObject({ approved: true });
    const matches = async () =>
      (
        (await (await call(`/app-api/item?key=${encodeURIComponent(seeded.key)}`)).json()) as {
          approved: { matches: boolean };
        }
      ).approved.matches;
    return { key: seeded.key, post, matches };
  }

  it("a Trial Reel only: the Reel itself goes out with trial_params, no regular post and no copy", async () => {
    const { key, matches } = await approvedWith("trial");
    expect(await matches()).toBe(true);
    await run(6);
    expect((await jobs()).map((j) => [j.item_key, j.state])).toEqual([[key, "done"]]);
    expect(w.raw).toHaveLength(1);
    expect(w.raw[0].body).toMatchObject({ trial_params: { graduation_strategy: "SS_PERFORMANCE" } });
    expect(w.calls.filter((c) => c.slug === "INSTAGRAM_POST_IG_USER_MEDIA")).toEqual([]);
    expect(await postedRows()).toHaveLength(1);
    expect(
      await env.DB.prepare("SELECT 1 FROM trial_posts")
        .all()
        .then((r) => r.results),
    ).toEqual([]);
  });

  it("regular or both changed to a Trial Reel only after approval: nothing goes out until approved again", async () => {
    const r = await approvedWith(null); // the account's default: both
    await r.post("/app-api/item/trial", { key: r.key, mode: "trial" });
    expect(await r.matches()).toBe(false);
    await run(6);
    expect(w.raw).toEqual([]);
    expect(w.calls.filter((c) => c.slug === "INSTAGRAM_POST_IG_USER_MEDIA")).toEqual([]);
  });

  it("a Trial Reel only changed to regular after approval: the tick refuses it, nothing goes out", async () => {
    const r = await approvedWith("trial");
    await r.post("/app-api/item/trial", { key: r.key, mode: "regular" });
    expect(await r.matches()).toBe(false);
    await run(6);
    expect(w.raw).toEqual([]);
    expect(w.calls.filter((c) => c.slug === "INSTAGRAM_POST_IG_USER_MEDIA")).toEqual([]);
    expect((await jobs())[0].last_error).toMatch(/Trial Reels choice changed after approval/);
  });

  it("an approval from before the choice was kept doesn't cover a Trial Reel only", async () => {
    const call = await signedIn();
    const { key } = await seedReel(w, { account: "demo_running" }); // approved with no options hash
    const r = await call("/app-api/item/trial", { method: "POST", body: JSON.stringify({ key, mode: "trial" }) });
    expect(r.status).toBe(200);
    const item = (await (await call(`/app-api/item?key=${encodeURIComponent(key)}`)).json()) as {
      approved: { matches: boolean };
    };
    expect(item.approved.matches).toBe(false);
    await run(6);
    expect(w.raw).toEqual([]);
    expect((await jobs()).map((j) => j.state)).not.toContain("done");
  });

  it("older true/false options read as both and regular", async () => {
    const call = await signedIn();
    const { key } = await seedReel(w, { account: "demo_running" });
    const mode = async () =>
      (
        (await (await call(`/app-api/item?key=${encodeURIComponent(key)}`)).json()) as {
          trial: { mode: string; explicit: boolean };
        }
      ).trial;
    await env.DB.prepare(`UPDATE plan_items SET options = '{"trial":true}' WHERE item_key = ?1`).bind(key).run();
    expect(await mode()).toMatchObject({ mode: "both", explicit: true });
    await env.DB.prepare(`UPDATE plan_items SET options = '{"trial":false}' WHERE item_key = ?1`).bind(key).run();
    expect(await mode()).toMatchObject({ mode: "regular", explicit: true });
  });

  it("switched off after the Reel went out: the queued trial copy doesn't go", async () => {
    const { key } = await seedReel(w, { account: "demo_running" });
    await run(3);
    await env.DB.prepare(`UPDATE plan_items SET options = '{"trial":false}' WHERE item_key = ?1`).bind(key).run();
    await run(1, 15);
    expect((await jobs())[1]).toMatchObject({ state: "done", last_error: "trial copy switched off" });
    expect(w.raw).toEqual([]);
  });

  it("the account settings left the app: the dashboard's Accounts page has them", async () => {
    const call = await signedIn();
    expect((await call("/app-api/account?account=demo_running")).status).toBe(404);
    expect(
      (
        await call("/app-api/account/trial", {
          method: "POST",
          body: JSON.stringify({ account: "demo_running", on: true }),
        })
      ).status,
    ).toBe(404);
  });
});

async function signedIn() {
  const fake: Verifiers = {
    registration: (async () => ({
      verified: true,
      registrationInfo: {
        credential: { id: "cred1", publicKey: new Uint8Array([1, 2, 3]), counter: 0, transports: ["internal"] },
      },
    })) as unknown as Verifiers["registration"],
    authentication: (async () => ({
      verified: true,
      authenticationInfo: { newCounter: 1 },
    })) as unknown as Verifiers["authentication"],
  };
  const ae = await testEnv(env, { PUBLIC_URL: "https://bongsu.test", RP_ID: "bongsu.test" } as Partial<Env>);
  let cookie = "";
  const call = async (path: string, init: RequestInit = {}) => {
    const r = await appRoutes(w.fetch, fake).request(
      `https://bongsu.test${path}`,
      { ...init, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) } },
      ae,
    );
    const set = r.headers.get("Set-Cookie");
    if (set) cookie = set.split(";")[0];
    return r;
  };
  await env.DB.prepare("INSERT INTO setup_codes (code_hash, expires_at) VALUES (?1, ?2)")
    .bind(await sha256Hex("CODE-1234"), Math.floor(Date.now() / 1000) + 600)
    .run();
  const o = (await (
    await call("/app-api/setup/options", { method: "POST", body: JSON.stringify({ code: "CODE-1234" }) })
  ).json()) as { challengeId: string };
  await call("/app-api/setup/verify", {
    method: "POST",
    body: JSON.stringify({ challengeId: o.challengeId, response: { id: "cred1" }, name: "t" }),
  });
  return call;
}
