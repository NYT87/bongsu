// @vitest-environment happy-dom
// The screens Phase 13 added, rendered with fetch faked at the API boundary (test/fake-api.ts).
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, PausedBanner, WorkspaceSheet } from "../src/App";
import { type DraftsAnswer, type Me, type Shared, SharedCtx, zoneToday } from "../src/common";
import { DraftsPage } from "../src/Drafts";
import { ApprovedText, RepeatCard, TrialCard, TrialCopy } from "../src/Item";
import { LeaveCard, VersionInfo, YouCard } from "../src/Settings";
import { StatsPage } from "../src/Stats";
import { fakeApi } from "./fake-api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const base: Me = {
  signedIn: true,
  locale: "en",
  setupNeeded: false,
  vapidPublicKey: "",
  dryRun: false,
  workspace: { id: "w1", name: "Demo Travel", mediaFolder: "UPLOADS", iconUrl: null },
  you: { name: "Ada", emailName: "ada", displayName: null, shownAs: "Ada" },
};

describe("the version card", () => {
  it("shows the app's release and commit, and the server's beside it", () => {
    vi.stubGlobal("fetch", () => new Promise(() => {})); // the deployed version.json: not needed here
    render(<VersionInfo me={{ ...base, server: { version: "0.7.0", commit: "abc1234" } }} />);
    expect(screen.getByText(__APP_VERSION__.commit)).toBeTruthy();
    expect(screen.getByText("abc1234").parentElement?.textContent).toBe("Server 0.7.0 abc1234");
  });

  it("says when the server's commit isn't known, and shows no server line signed out", () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    const { unmount } = render(<VersionInfo me={{ ...base, server: { version: "0.7.0", commit: null } }} />);
    expect(screen.getByText("unknown commit")).toBeTruthy();
    unmount();
    render(<VersionInfo me={{ ...base, server: null }} />);
    expect(screen.queryByText(/^Server/)).toBeNull();
  });
});

describe("the Stats tab", () => {
  it("marks an account whose connection is gone", async () => {
    const account = (id: string, connected: boolean) => ({
      id,
      platform: "instagram",
      handle: id,
      title: id,
      connected,
      followers: 5,
      change: null,
      since: null,
    });
    fakeApi({
      "GET stats": {
        body: { days: 7, accounts: [account("demo_travel", true), account("demo_running", false)], recent: [] },
      },
    });
    render(<StatsPage />);
    const row = async (name: string) => (await screen.findByText(name)).closest("li")?.textContent;
    expect(await row("demo_running")).toContain("Not connected");
    expect(await row("demo_travel")).not.toContain("Not connected");
  });
});

describe("the privacy policy and terms", () => {
  const links = () => ["Privacy", "Terms"].map((name) => screen.getByRole("link", { name }).getAttribute("href"));

  it("are linked from the sign-in screen", async () => {
    fakeApi({ "GET me": { body: { signedIn: false, setupNeeded: false, vapidPublicKey: "", locale: "en" } } });
    render(<App />);
    await screen.findByRole("button", { name: "Sign in with passkey" });
    expect(links()).toEqual(["/privacy/", "/terms/"]);
  });

  it("are linked from Settings, under the version", () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    render(<VersionInfo me={base} />);
    expect(links()).toEqual(["/privacy/", "/terms/"]);
  });
});

describe("the You card", () => {
  it("shows the workspace's name in the label, and the person's own name as the placeholder", () => {
    render(<YouCard me={base} onRefresh={() => {}} />);
    const shown = screen.getByLabelText("Shown in Demo Travel as") as HTMLInputElement;
    expect(shown.placeholder).toBe("Ada");
    expect(shown.value).toBe("");
  });

  it("falls back to the email's name for the placeholder when the person has no name yet", () => {
    render(
      <YouCard
        me={{ ...base, you: { name: null, emailName: "ada", displayName: null, shownAs: "ada" } }}
        onRefresh={() => {}}
      />,
    );
    expect((screen.getByLabelText("Shown in Demo Travel as") as HTMLInputElement).placeholder).toBe("ada");
  });

  it("saves a field alone, says so under it, and asks the app to refresh", async () => {
    const calls = fakeApi({ "POST me/display-name": { body: { ok: true } } });
    const onRefresh = vi.fn();
    render(<YouCard me={base} onRefresh={onRefresh} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Shown in Demo Travel as"), " Captain  ");
    await user.click(screen.getByRole("button", { name: "Save: Shown in Demo Travel as" }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
    expect(calls).toEqual([{ method: "POST", path: "me/display-name", body: { name: "Captain" } }]);
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("shows the server's refusal inline, under the field that was saved only", async () => {
    fakeApi({ "POST me/name": { status: 400, body: { error: "A name is at most 60 characters." } } });
    const onRefresh = vi.fn();
    render(<YouCard me={base} onRefresh={onRefresh} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Save: Name" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("A name is at most 60 characters.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(onRefresh).not.toHaveBeenCalled();
  });
});

describe("the workspace picker", () => {
  const me: Me = {
    ...base,
    workspaces: [
      { id: "w1", name: "Demo Travel", role: "admin", iconUrl: "/icons/w1.png", shownAs: "Ada" },
      { id: "w2", name: "Demo Running", role: "editor", iconUrl: null, shownAs: "Captain" },
      { id: "w3", name: "Demo Cooking", role: "creator", iconUrl: null, shownAs: null },
    ],
  };
  const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;

  it("says 'Shown as …' only where the name differs from the person's own", () => {
    render(<WorkspaceSheet me={me} onClose={() => {}} onSwitched={() => {}} />);
    expect(within(row("Demo Running")).getByText("Shown as Captain")).toBeTruthy();
    expect(within(row("Demo Travel")).queryByText(/Shown as/)).toBeNull();
    expect(within(row("Demo Cooking")).queryByText(/Shown as/)).toBeNull();
  });

  it("compares with the email's name when the person has no name, so nobody sees it under every workspace", () => {
    const nameless: Me = {
      ...me,
      you: { name: null, emailName: "ada", displayName: null, shownAs: "ada" },
      workspaces: me.workspaces?.map((w) => ({ ...w, shownAs: "ada" })),
    };
    render(<WorkspaceSheet me={nameless} onClose={() => {}} onSwitched={() => {}} />);
    expect(screen.queryByText(/Shown as/)).toBeNull();
  });

  it("shows a workspace's icon, and nothing for one without", () => {
    render(<WorkspaceSheet me={me} onClose={() => {}} onSwitched={() => {}} />);
    expect(row("Demo Travel").querySelector("img.ws-icon")?.getAttribute("src")).toBe("/icons/w1.png");
    expect(row("Demo Running").querySelector("img")).toBeNull();
  });

  it("opens with the focus on the current workspace, wherever it is in the list", () => {
    const second: Me = { ...me, workspace: { ...me.workspace, id: "w2", name: "Demo Running" } as Me["workspace"] };
    render(<WorkspaceSheet me={second} onClose={() => {}} onSwitched={() => {}} />);
    const button = row("Demo Running").querySelector("button");
    expect(button?.getAttribute("aria-current")).toBe("true");
    expect(document.activeElement).toBe(button);
  });

  it("marks where the session is, and a click on another moves the session there, to Today", async () => {
    location.hash = "#/stats";
    const calls = fakeApi({ "POST session/workspace": { body: { ok: true, id: "w2" } } });
    const onSwitched = vi.fn();
    render(<WorkspaceSheet me={me} onClose={() => {}} onSwitched={onSwitched} />);
    expect(row("Demo Travel").querySelector("button")?.getAttribute("aria-current")).toBe("true");
    await userEvent.setup().click(within(row("Demo Running")).getByRole("button"));
    await waitFor(() => expect(onSwitched).toHaveBeenCalledOnce());
    expect(calls).toEqual([{ method: "POST", path: "session/workspace", body: { id: "w2" } }]);
    expect(location.hash).toBe("#/");
  });

  it("says so when the person is no longer in the workspace they chose", async () => {
    fakeApi({ "POST session/workspace": { status: 403, body: { error: "forbidden" } } });
    render(<WorkspaceSheet me={me} onClose={() => {}} onSwitched={() => {}} />);
    await userEvent.setup().click(within(row("Demo Running")).getByRole("button"));
    expect((await screen.findByRole("alert")).textContent).toBe("You're no longer in that workspace.");
  });
});

describe("the Trial Reel copy", () => {
  const trial = {
    on: true,
    capable: true,
    mode: "both" as const,
    byDefault: "both" as const,
    explicit: false,
    permalink: null,
    at: null,
    results: null,
  };

  it("a copy closed without going out says it wasn't posted and why, not that it's still posting (#99)", () => {
    const { container, rerender } = render(
      <TrialCopy trial={{ ...trial, state: "done", error: "trial copy switched off" }} />,
    );
    expect(container.textContent).toBe("Trial Reel not posted: trial copy switched off");
    expect(container.querySelector(".ds-badge--danger")).toBeNull(); // nothing went wrong
    rerender(<TrialCopy trial={{ ...trial, state: "pending", error: null }} />);
    expect(container.textContent).toBe("Trial Reel posting the trial copy…");
    rerender(<TrialCopy trial={{ ...trial, state: "failed", error: "Instagram busy" }} />);
    expect(container.querySelector(".ds-badge--danger")).toBeTruthy();
  });
});

describe("the Trial Reels choice", () => {
  const base = {
    on: false,
    capable: true,
    mode: "regular" as const,
    byDefault: "both" as const,
    explicit: true,
    state: "planned",
  };
  const card = (t: Partial<typeof base>) =>
    render(
      <TrialCard
        keyId="reel:x/y"
        account="demo_running"
        trial={{ ...base, ...t, error: null, permalink: null, at: null, results: null }}
        onSaved={() => {}}
      />,
    );

  it("shows the mode, saves a pick, and goes back to the default with null", async () => {
    const calls = fakeApi({ "POST item/trial": { status: 200, body: {} } });
    card({});
    expect(screen.getByRole("button", { name: "Regular" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Both" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText(/default is Both/)).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Trial Reel only" }));
    await user.click(screen.getByRole("button", { name: "Use the default" }));
    const bodies = calls.filter((c) => c.path === "item/trial").map((c) => c.body);
    expect(bodies).toEqual([
      { key: "reel:x/y", mode: "trial" },
      { key: "reel:x/y", mode: null },
    ]);
  });
});

describe("an unavailable Trial Reels choice", () => {
  it("says a Both choice on an account that can't post Trial Reels goes out regular", () => {
    render(
      <TrialCard
        keyId="reel:x/y"
        account="demo_running"
        trial={{
          on: false,
          capable: false,
          mode: "both",
          byDefault: "regular",
          explicit: true,
          state: "planned",
          error: null,
          permalink: null,
          at: null,
          results: null,
        }}
        onSaved={() => {}}
      />,
    );
    expect(screen.getByText(/this Reel goes out as a regular Reel/)).toBeTruthy();
  });
});

describe("who approved and who paused", () => {
  it("names the approver when the approval still matches", () => {
    render(<ApprovedText approved={{ at: "2026-10-21T02:56:18Z", matches: true, by: "Ada" }} />);
    expect(screen.getByText(/^Approved by Ada, .*exactly as shown\.$/)).toBeTruthy();
  });

  it("leaves the name out of an approval that has none, and says what changed once it doesn't match", () => {
    const { container, rerender } = render(<ApprovedText approved={{ at: "2026-10-21T02:56:18Z", matches: true }} />);
    expect(container.textContent).toMatch(/^Approved .*exactly as shown\.$/);
    expect(container.textContent).not.toMatch(/Approved by/);
    rerender(<ApprovedText approved={{ at: "2026-10-21T02:56:18Z", matches: false, by: "Ada" }} />);
    expect(container.textContent).toBe("Approved before, but something changed since: approve again.");
  });

  it("the paused banner names who paused, or says nothing goes out", () => {
    const { container, rerender } = render(<PausedBanner pausedBy="Ada" />);
    expect(container.textContent).toContain("Paused by Ada. Nothing goes out until you resume.");
    rerender(<PausedBanner />);
    expect(container.textContent).toContain("Nothing goes out until you resume.");
    expect(container.textContent).not.toContain("Paused by");
  });
});

describe("scheduling a draft to several accounts (#30)", () => {
  const answer: DraftsAnswer = {
    accounts: ["demo_travel", "demo_bsky"],
    accountInfo: { demo_travel: { platform: "instagram" }, demo_bsky: { platform: "bluesky" } },
    drafts: [
      {
        id: "d_x",
        kind: "photo",
        account: "demo_travel",
        source: "pwa",
        created_by: "owner",
        created_at: "2026-10-19 10:00",
        // the payload type is a string record with media beside it: a literal needs the cast
        payload: {
          name: "photo",
          folder: "20261020_DEMO",
          caption: "Hello",
          media: ["m1"],
        } as unknown as DraftsAnswer["drafts"][number]["payload"],
      },
    ],
  };
  const page = (data = answer) =>
    render(
      <SharedCtx.Provider
        value={{ drafts: { data, error: null, reload: () => {}, stale: null, at: null } } as unknown as Shared}
      >
        <DraftsPage />
      </SharedCtx.Provider>,
    );
  const keys = ["post:20261020_DEMO/photo.demo_travel", "post:20261020_DEMO/photo.demo_bsky"];

  it("sends every account picked, then opens the item whose caption was shortened", async () => {
    const calls = fakeApi({
      "GET uploads/enabled": { body: { enabled: false, stores: [] } },
      "POST drafts/d_x/schedule": { body: { key: keys[0], keys, shortened: ["demo_bsky"] } },
    });
    page();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Schedule…" }));
    const picks = screen.getByRole("group", { name: "Accounts" });
    expect(within(picks).getByRole("button", { name: "Instagram @demo_travel" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.queryByText(/Each account gets its own item/)).toBeNull();
    await user.click(within(picks).getByRole("button", { name: "Bluesky @demo_bsky" }));
    expect(screen.getByText(/Each account gets its own item/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Schedule" }));
    await waitFor(() => expect(location.hash).toBe(`#/item/${encodeURIComponent(keys[1])}`));
    const sent = calls.find((c) => c.path === "drafts/d_x/schedule")?.body as Record<string, unknown>;
    expect(sent.accounts).toEqual(["demo_travel", "demo_bsky"]);
    expect(sent.account).toBeUndefined();
  });

  it("tells accounts with the same name apart by their platform: its icon, or its name when it has none", async () => {
    fakeApi({ "GET uploads/enabled": { body: { enabled: false, stores: [] } } });
    page({
      ...answer,
      accounts: ["demo_travel", "demo-travel", "demo.travel"],
      accountInfo: {
        demo_travel: { platform: "instagram" },
        "demo-travel": { platform: "youtube" },
        "demo.travel": { platform: "fakenet" },
      },
    });
    await userEvent.setup().click(screen.getByRole("button", { name: "Schedule…" }));
    const chip = (name: string) => screen.getByRole("button", { name });
    expect(chip("Instagram @demo_travel").querySelector("svg")).toBeTruthy();
    expect(chip("Youtube @demo-travel").querySelector("svg")).toBeTruthy();
    const plain = chip("Fakenet @demo.travel");
    expect(plain.querySelector("svg")).toBeNull();
    expect(plain.querySelector(".vh")).toBeNull();
  });

  it("opens a repeat's schedule form on the date and time the draft carries", async () => {
    fakeApi({ "GET uploads/enabled": { body: { enabled: false, stores: [] } } });
    const d = answer.drafts[0];
    const withDate = { ...answer, drafts: [{ ...d, payload: { ...d.payload, date: "2027-01-05", time: "09:30" } }] };
    render(
      <SharedCtx.Provider
        value={
          { drafts: { data: withDate, error: null, reload: () => {}, stale: null, at: null } } as unknown as Shared
        }
      >
        <DraftsPage />
      </SharedCtx.Provider>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Schedule…" }));
    expect((screen.getByLabelText(/^Date/) as HTMLInputElement).value).toBe("2027-01-05");
    expect((screen.getByLabelText(/^Time/) as HTMLInputElement).value).toBe("09:30");
  });

  it("asks for an account when none is picked, and sends nothing", async () => {
    const calls = fakeApi({ "GET uploads/enabled": { body: { enabled: false, stores: [] } } });
    page();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Schedule…" }));
    await user.click(screen.getByRole("button", { name: "Instagram @demo_travel" }));
    await user.click(screen.getByRole("button", { name: "Schedule" }));
    expect(await screen.findByText("Pick at least one account.")).toBeTruthy();
    expect(calls.some((c) => c.path.startsWith("drafts/"))).toBe(false);
  });
});

describe("repeating a published post", () => {
  it("sends the cycle, and stops it", async () => {
    const calls = fakeApi({ "POST item/repeat": { body: {} } });
    const onSaved = vi.fn();
    const rule = { everyDays: 14, until: null, times: 3, made: 1, next: "2026-11-03 18:00" };
    render(<RepeatCard keyId="post:x/y" repeat={rule} onSaved={onSaved} />);
    expect(screen.getByText("Every 14 days · next copy 2026-11-03 18:00 · 1 made")).toBeTruthy();
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText("Every"));
    await user.type(screen.getByLabelText("Every"), "2");
    await user.type(screen.getByLabelText("Copies (optional)"), "3");
    await user.click(screen.getByRole("button", { name: "Weeks" }));
    await user.click(screen.getByRole("button", { name: "Save the cycle" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(calls[0].body).toEqual({ key: "post:x/y", every: 2, unit: "weeks", times: 3 });
    await user.click(screen.getByRole("button", { name: "Stop repeating" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));
    expect(calls[1].body).toEqual({ key: "post:x/y", every: null });
  });

  it("shows the server's refusal", async () => {
    fakeApi({ "POST item/repeat": { status: 400, body: { error: "give an end date or a number of copies" } } });
    render(<RepeatCard keyId="post:x/y" repeat={null} onSaved={() => {}} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Save the cycle" }));
    expect((await screen.findByRole("alert")).textContent).toContain("end date");
    expect(screen.queryByRole("button", { name: "Stop repeating" })).toBeNull();
  });
});

describe("leaving the workspace", () => {
  it("asks first, then leaves, goes to Today and refreshes", async () => {
    location.hash = "#/settings";
    const calls = fakeApi({ "POST session/leave": { body: { left: "w1" } } });
    const onLeft = vi.fn();
    render(<LeaveCard me={base} onLeft={onLeft} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Leave Demo Travel" }));
    const ask = screen.getByRole("alertdialog", { name: "Leave Demo Travel?" });
    await user.click(within(ask).getByRole("button", { name: "Leave Demo Travel" }));
    await waitFor(() => expect(onLeft).toHaveBeenCalledOnce());
    expect(calls).toEqual([{ method: "POST", path: "session/leave", body: {} }]);
    expect(location.hash).toBe("#/");
  });

  it("says why when the last admin can't leave, and stays", async () => {
    fakeApi({
      "POST session/leave": {
        status: 409,
        body: { error: "a workspace keeps one admin: make someone else admin first" },
      },
    });
    const onLeft = vi.fn();
    render(<LeaveCard me={base} onLeft={onLeft} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Leave Demo Travel" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Leave Demo Travel" }));
    expect((await screen.findByRole("status")).textContent).toMatch(/make someone else admin first/);
    expect(onLeft).not.toHaveBeenCalled();
  });
});

describe("the theme (#141)", () => {
  it("applies the person's saved theme, and Settings changes it at once and saves it for every device", async () => {
    location.hash = "#/settings";
    const calls = fakeApi({
      "GET me": { body: { ...base, you: { ...base.you, theme: "dark" } } },
      "GET platforms": { body: { platforms: [] } },
      "POST me/theme": { body: { theme: "light" } },
    });
    render(<App />);
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
    const pick = (await screen.findByLabelText("Theme")) as HTMLSelectElement;
    expect(pick.value).toBe("dark");
    await userEvent.setup().selectOptions(pick, "light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(calls.filter((c) => c.method === "POST")).toEqual([
      { method: "POST", path: "me/theme", body: { theme: "light" } },
    ]);
    location.hash = "";
  });
});

describe("the Accounts card", () => {
  const providers = (ready: string[]) =>
    ["instagram", "youtube", "threads"].map((p) => ({ provider: p, platform: p, label: p, ready: ready.includes(p) }));
  const channel = {
    id: "c1",
    provider: "youtube",
    platform: "youtube",
    label: "Demo Channel",
    status: "ok",
    accounts: ["demo_travel"],
  };
  const card = async (body: object) => {
    location.hash = "#/settings";
    const calls = fakeApi({
      "GET me": { body: { ...base, connects: true } },
      "GET connections": { body },
      "POST connect/instagram/start": { status: 400, body: { error: "not now" } },
    });
    render(<App />);
    // Settings loads in steps: on a busy CI runner it can take more than the default second
    const heading = await screen.findByRole("heading", { name: "Accounts" }, { timeout: 4000 });
    const el = heading.closest(".ds-card") as HTMLElement;
    return { calls, el };
  };
  afterEach(() => {
    location.hash = "";
  });

  it("shows each connection with its platform's icon, and an icon for each platform that can be connected", async () => {
    const { calls, el } = await card({ connections: [channel], providers: providers(["instagram", "youtube"]) });
    const row = within(el).getByRole("listitem");
    expect(row.textContent).toBe("Youtube: Demo ChannelReconnect");
    expect(row.querySelector("svg")).not.toBeNull();
    expect(within(el).getByRole("heading", { name: "Connect new account" })).toBeTruthy();
    expect(within(el).getByRole("button", { name: "Connect Youtube" }).querySelector("svg")).not.toBeNull();
    await userEvent.setup().click(within(el).getByRole("button", { name: "Connect Instagram" }));
    expect(await within(el).findByText("not now")).toBeTruthy();
    expect(calls.some((c) => c.path === "connect/instagram/start")).toBe(true);
    // Threads isn't set up: nothing about it here
    expect(el.textContent).not.toMatch(/threads|OAuth/i);
  });

  it("has no way to connect when no platform is set up", async () => {
    const { el } = await card({ connections: [], providers: providers([]) });
    expect(await within(el).findByText("Nothing connected yet.")).toBeTruthy();
    expect(within(el).queryByRole("heading", { name: "Connect new account" })).toBeNull();
    expect(within(el).queryByRole("button")).toBeNull();
  });
});

describe("the dashboard link", () => {
  const as = (role: "admin" | "editor" | "creator"): Me => ({
    ...base,
    workspaces: [{ id: "w1", name: "Demo Travel", role, iconUrl: null, shownAs: null }],
  });
  const app = async (role: "admin" | "editor" | "creator", hash: string) => {
    location.hash = hash;
    fakeApi({ "GET me": { body: as(role) } });
    render(<App />);
    return screen.findByRole("navigation", { name: "Sections" });
  };
  afterEach(() => {
    location.hash = "";
  });

  // happy-dom applies no media queries: the class is what the CSS hides below the breakpoint (styles.test.ts)
  it("the dashboard link sits in the side menu only, not in Settings", async () => {
    const nav = await app("admin", "#/");
    const link = within(nav).getByRole("link", { name: "Dashboard" });
    expect(link.getAttribute("href")).toBe("/dashboard/?w=w1");
    expect(link.classList.contains("side-only")).toBe(true);
    cleanup();
    await app("admin", "#/settings");
    expect(screen.getAllByRole("link", { name: "Dashboard" })).toHaveLength(1);
    cleanup();
    expect(within(await app("creator", "#/")).queryByRole("link", { name: "Dashboard" })).toBeNull();
  });
});

describe("the calendar", () => {
  afterEach(() => {
    location.hash = "";
  });

  it("the calendar's cells name their posts", async () => {
    location.hash = "#/calendar";
    const today = zoneToday();
    fakeApi({
      "GET me": { body: base },
      [`GET calendar?month=${today.slice(0, 7)}`]: {
        body: {
          events: [
            {
              date: today,
              time: "09:00",
              platform: "instagram",
              format: "reel",
              label: "Reel",
              title: "Harbour at dawn",
              status: "approved",
              key: "demo_travel:r1",
              account: "demo_travel",
            },
          ],
          warnings: [],
        },
      },
    });
    render(<App />);
    const cell = await screen.findByRole("button", { name: /, today:/, pressed: true });
    await waitFor(() => expect(cell.querySelector(".cal-name")?.textContent).toBe("Harbour at dawn"));
    expect(cell.querySelector(".cal-name.muted")).toBeNull();
  });

  it("shows a name the owner set as typed, and only a file name made readable", async () => {
    location.hash = "#/calendar";
    const today = zoneToday();
    const event = (title: string, file: string) => ({
      date: today,
      time: "09:00",
      platform: "instagram",
      format: "video",
      label: "Reel",
      title,
      status: "approved",
      key: `reel:20260823_LISBON/${file}`,
      account: "demo_travel",
    });
    fakeApi({
      "GET me": { body: base },
      [`GET calendar?month=${today.slice(0, 7)}`]: {
        body: {
          events: [event("short0_new_video", "d_1a2b"), event("short5_lisbon_food", "short5_lisbon_food")],
          warnings: [],
        },
      },
    });
    render(<App />);
    const cell = await screen.findByRole("button", { name: /, today:/, pressed: true });
    await waitFor(() =>
      expect([...cell.querySelectorAll(".cal-name")].map((n) => n.textContent)).toEqual([
        "short0_new_video",
        "Lisbon food",
      ]),
    );
  });

  it("marks a YouTube Short and a video apart, and names both under the grid", async () => {
    location.hash = "#/calendar";
    const today = zoneToday();
    const video = (label: string) => ({
      date: today,
      time: "09:00",
      platform: "youtube",
      format: "video",
      label,
      title: `A ${label}`,
      status: "public",
      url: `https://youtu.be/${label}`,
      account: "UCdemo",
    });
    fakeApi({
      "GET me": { body: base },
      [`GET calendar?month=${today.slice(0, 7)}`]: { body: { events: ["Short", "Video"].map(video), warnings: [] } },
    });
    render(<App />);
    const cell = await screen.findByRole("button", { name: /1 Youtube Short, 1 Youtube Video$/i });
    expect([...cell.querySelectorAll(".cal-dots .dot")].map((d) => d.classList.contains("short"))).toEqual([
      true,
      false,
    ]);
    const legend = document.querySelector(".legend") as HTMLElement;
    expect(legend.textContent).toMatch(/Youtube ShortYoutube Video/i);
    const grid = document.querySelector(".cal") as HTMLElement;
    expect(grid.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("an Instagram post that wasn't planned here opens on Instagram from its icon, and has no page in the app", async () => {
    location.hash = "#/calendar";
    const today = zoneToday();
    const event = {
      date: today,
      time: "09:00",
      platform: "instagram",
      format: "video",
      label: "Reel",
      title: "Ferry at dusk",
      status: "posted",
      url: "https://www.instagram.com/reel/A1/",
      account: "demo_travel",
      account_name: "Demo Travel",
      posted_at: `${today} 09:00`,
    };
    fakeApi({
      "GET me": { body: base },
      [`GET calendar?month=${today.slice(0, 7)}`]: { body: { events: [event], warnings: [] } },
    });
    render(<App />);
    const row = (await screen.findByText("Ferry at dusk", { selector: "strong" })).closest("li") as HTMLElement;
    expect(
      within(row)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual([event.url]);
    expect(row.textContent).toContain("@demo_travel");
  });

  it("a day with more than three posts says how many more", async () => {
    location.hash = "#/calendar";
    const today = zoneToday();
    const event = (i: number) => ({
      date: today,
      time: `0${i}:00`,
      platform: "instagram",
      format: "reel",
      label: "Reel",
      title: `Post ${i}`,
      status: "approved",
      key: `demo_travel:r${i}`,
      account: "demo_travel",
    });
    fakeApi({
      "GET me": { body: base },
      [`GET calendar?month=${today.slice(0, 7)}`]: { body: { events: [1, 2, 3, 4].map(event), warnings: [] } },
    });
    render(<App />);
    const cell = await screen.findByRole("button", { name: /, today:/, pressed: true });
    await waitFor(() => expect(cell.querySelectorAll(".cal-name").length).toBe(4));
    expect(cell.querySelector(".cal-name.muted")?.textContent).toBe("+1");
  });
});
