// @vitest-environment happy-dom
// The content screens apart from the app's chrome: their routes and titles, and a cache of the person's workspace, so
// two workspaces never read each other's answers in the same browser.
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cacheGet, cachePut, type Me, setCacheScope } from "../src/common";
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
