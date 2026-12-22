// @vitest-environment happy-dom
// The content screens apart from the app's chrome: their routes and titles, and a cache of the person's workspace, so
// two workspaces never read each other's answers in the same browser.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cacheGet, cachePut, type Me, setCacheScope, zoneShift } from "../src/common";
import { applyContent, ContentProviders, contentRoute, useSharedState } from "../src/content";
import { fakeApi } from "./fake-api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setCacheScope("");
});

describe("the cache", () => {
  it("two workspaces never read each other's cache", () => {
    setCacheScope("w_a");
    cachePut("queue", 1);
    setCacheScope("w_b");
    expect(cacheGet("queue")).toBeNull();
    setCacheScope("w_a");
    expect(cacheGet<number>("queue")?.data).toBe(1);
  });
});

const me: Me = {
  signedIn: true,
  locale: "en",
  timezone: "UTC",
  setupNeeded: false,
  vapidPublicKey: "",
  dryRun: false,
  workspace: { id: "w1", name: "Demo Travel", mediaFolder: "UPLOADS", iconUrl: null },
  you: { name: "Ada", emailName: "ada", displayName: null, shownAs: "Ada" },
};

/** The screens as the app's shell shows them: the shared lists, the person, and one content route's page. */
function Host({ route }: { route: string }) {
  const shared = useSharedState();
  return (
    <ContentProviders me={me} shared={shared}>
      {contentRoute(route, null, () => {})?.page}
    </ContentProviders>
  );
}

describe("the content module", () => {
  it("the content routes and their titles; Settings is the app's own", () => {
    const noop = () => {};
    expect(contentRoute("/queue", null, noop)?.title).toBe("Queue");
    expect(contentRoute("/calendar", null, noop)?.title).toBe("Calendar");
    expect(contentRoute("/stats/youtube/demo_running", null, noop)?.title).toBe("Channel");
    expect(contentRoute("", null, noop)?.title).toBe("Today");
    // an item's page is titled by its name once it's known, else by its key
    expect(contentRoute("/item/reel%3Ax%2Fshort1", { key: "reel:x/short1", title: "Lisbon" }, noop)?.title).toBe(
      "Lisbon",
    );
    expect(contentRoute("/settings", null, noop)).toBeNull();
  });

  it("a Shorts comment waiting for approval is on Today and in the Queue, and opens its own page", async () => {
    const key = "comment:vidWAITING1";
    fakeApi({
      "GET status": { body: { paused: false } },
      "GET queue?days=7": { body: { items: [] } },
      "GET queue?days=60": { body: { items: [] } },
      "GET shorts/waiting": {
        body: { comments: [{ key, account: "demo_running", title: "Demo Short", label: null }] },
      },
      [`GET item?key=${encodeURIComponent(key)}`]: {
        body: {
          key,
          account: "demo_running",
          caption: "Where to next?",
          problems: [],
          approved: null,
          fingerprint: "f",
        },
      },
    });
    applyContent(me, []);
    const href = `#/item/${encodeURIComponent(key)}`;
    for (const route of ["", "/queue"]) {
      render(<Host route={route} />);
      expect((await screen.findByRole("link", { name: /Demo Short/ })).getAttribute("href")).toBe(href);
      if (route)
        expect(document.body.textContent).not.toContain(
          "Nothing scheduled. Posts arrive from the inbox, from a draft, or from an agent: see",
        );
      cleanup();
    }
    render(<Host route={href.slice(1)} />);
    await screen.findByText("Where to next?");
    await screen.findByRole("heading", { name: "Demo Short" });
    expect(screen.getByRole("button", { name: "Approve the comment" })).toHaveProperty("disabled", false);
  });

  it("Next 3 days lists the videos scheduled on YouTube itself, with their day", async () => {
    applyContent(me, []);
    const tomorrow = zoneShift(1);
    fakeApi({
      "GET status": { body: { paused: false } },
      "GET queue?days=7": { body: { items: [] } },
      "GET day": { body: { events: [], warnings: [] } },
      [`GET day?date=${tomorrow}&days=3`]: {
        body: {
          events: [
            {
              date: tomorrow,
              time: "18:00",
              platform: "youtube",
              format: "video",
              label: "Video",
              title: "Demo video",
              status: "scheduled",
              url: "https://youtu.be/vidTOMORROW",
              account: "demo_running",
              account_name: "Demo Running",
            },
          ],
          warnings: [],
        },
      },
    });
    render(<Host route="" />);
    const row = await screen.findByRole("link", { name: /Demo video/ });
    expect(row.textContent).toContain("Tomorrow · 18:00");
    expect(row.getAttribute("href")).toBe(`#/video/demo_running/vidTOMORROW?d=${tomorrow}`);
  });

  it("the screens call the app's API and cache their workspace's answers", async () => {
    const calls = fakeApi({
      "GET status": { body: { paused: false } },
      "GET queue?days=7": { body: { items: [] } },
      "GET drafts": { body: { drafts: [], accounts: [] } },
      "GET comments/unseen": { body: { n: 0 } },
    });
    applyContent(me, []);
    render(<Host route="/queue" />);
    await waitFor(() => expect(calls.map((c) => c.path)).toContain("status"));
    cachePut("x", 1);
    expect(Object.keys(localStorage).some((k) => k.endsWith(":w1:x"))).toBe(true);
  });
});
