// The screens Phase 13 added, rendered through the dashboard itself with fetch faked at the API boundary: the Icon card
// and Edit name on Members, and the sidebar that shows both.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axeProblems } from "../../web/test/axe";
import { App } from "../src/App";
import { fakeApi } from "./fake-api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The workspace as the server has it now: what the tests change, and the sidebar reads back. */
let ws: { name: string; iconUrl: string | null };
let people: { userId: string; email: string; name: string; displayName: string | null; role: string }[];
beforeEach(() => {
  ws = { name: "Demo Travel", iconUrl: null };
  people = [{ userId: "u1", email: "ada@example.com", name: "Ada", displayName: null, role: "admin" }];
});

const state = () => ({
  bootstrapNeeded: false,
  setupTokenSet: false,
  signedIn: true,
  user: { id: "u1", email: "ada@example.com", name: people[0].name },
  instanceAdmin: false,
  role: "admin",
  noWorkspace: false,
  anyWorkspace: true,
  workspace: { id: "w1", ...ws },
  workspaces: [{ id: "w1", name: ws.name, role: "admin", iconUrl: ws.iconUrl }],
  dryRun: false,
  publicUrl: "https://bongsu.example.com",
});

const open = (path: string) => {
  history.replaceState(null, "", `/dashboard/${path}`);
  return render(<App />);
};
const sidebar = () => document.querySelector("aside.ds-app__sidebar") as HTMLElement;
const png = () => new File([new Uint8Array([137, 80, 78, 71])], "mark.png", { type: "image/png" });

describe("Settings: the Icon card", () => {
  const settings = () => ({
    body: {
      name: ws.name,
      timezone: "UTC",
      digestHour: 8,
      dryRun: false,
      publicUrl: "https://bongsu.example.com",
      ntfy: { set: false, host: null },
      encryptionKeySet: true,
      iconUrl: ws.iconUrl,
      server: { version: "0.7.0", commit: null },
    },
  });

  it("shows the app's version and commit beside the server's", async () => {
    fakeApi({ "GET state": () => ({ body: state() }), "GET settings": settings });
    open("settings");
    const card = (await screen.findByRole("heading", { name: "Version" })).closest(".ds-card") as HTMLElement;
    expect(within(card).getByText(__APP_VERSION__.commit)).toBeTruthy();
    expect(within(card).getByText("unknown commit")).toBeTruthy();
    expect(card.textContent).toContain("0.7.0");
  });

  it("links the instance's privacy policy and terms under the version", async () => {
    fakeApi({ "GET state": () => ({ body: state() }), "GET settings": settings });
    open("settings");
    const card = (await screen.findByRole("heading", { name: "Version" })).closest(".ds-card") as HTMLElement;
    expect(within(card).getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe("/privacy/");
    expect(within(card).getByRole("link", { name: "Terms" }).getAttribute("href")).toBe("/terms/");
  });

  it("uploads a PNG, then the card and the sidebar both show the new icon", async () => {
    const calls = fakeApi({
      "GET state": () => ({ body: state() }),
      "GET settings": settings,
      "PUT settings/icon": () => {
        ws.iconUrl = "/icons/w1.png";
        return { body: { ok: true } };
      },
    });
    open("settings");
    const user = userEvent.setup();
    expect(await screen.findByText("No icon: the app's own is used.")).toBeTruthy();
    expect(sidebar().querySelector("img.ws-avatar")).toBeNull();
    await user.upload(screen.getByLabelText("Upload an icon"), png());
    expect(await screen.findByText("Icon saved.")).toBeTruthy();
    await waitFor(() => expect(sidebar().querySelector("img.ws-avatar")?.getAttribute("src")).toBe("/icons/w1.png"));
    expect(document.querySelector("img.icon-preview")?.getAttribute("src")).toBe("/icons/w1.png");
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ type: "image/png", name: "mark.png" });
  });

  it("shows the server's refusal in the card, and changes nothing", async () => {
    fakeApi({
      "GET state": () => ({ body: state() }),
      "GET settings": settings,
      "PUT settings/icon": { status: 400, body: { error: "The icon must be square." } },
    });
    open("settings");
    await userEvent.setup().upload(await screen.findByLabelText("Upload an icon"), png());
    const card = (await screen.findByText("The icon must be square.")).closest(".ds-card") as HTMLElement;
    expect(within(card).getByRole("heading", { name: "Icon" })).toBeTruthy();
    expect(screen.queryByText("Icon saved.")).toBeNull();
    expect(sidebar().querySelector("img.ws-avatar")).toBeNull();
  });

  it("removes the icon, and the sidebar drops it", async () => {
    ws.iconUrl = "/icons/w1.png";
    const calls = fakeApi({
      "GET state": () => ({ body: state() }),
      "GET settings": settings,
      "DELETE settings/icon": () => {
        ws.iconUrl = null;
        return { body: { ok: true } };
      },
    });
    open("settings");
    await waitFor(() => expect(sidebar().querySelector("img.ws-avatar")).not.toBeNull());
    await userEvent.setup().click(await screen.findByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Icon removed.")).toBeTruthy();
    await waitFor(() => expect(sidebar().querySelector("img.ws-avatar")).toBeNull());
    expect(calls.some((c) => c.method === "DELETE" && c.path === "settings/icon")).toBe(true);
  });
});

describe("Settings: archiving the workspace (#138)", () => {
  const settings = {
    name: "Demo Travel",
    timezone: "UTC",
    digestHour: 8,
    dryRun: false,
    publicUrl: "https://bongsu.example.com",
    ntfy: { set: false, host: null },
    encryptionKeySet: true,
    iconUrl: null,
    server: { version: "0.7.0", commit: null },
  };

  it("archives after a confirm that says only an instance admin restores it, then opens the next workspace", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const calls = fakeApi({
      "GET state": () => ({ body: state() }),
      "GET settings": { body: settings },
      "POST settings/archive": { body: { archived: true } },
    });
    open("settings");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Archive Demo Travel" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toMatch(/only an instance admin can restore it/);
    await user.click(within(dialog).getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard/"));
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual(["settings/archive"]);
  });
});

describe("Members: Edit name", () => {
  const routes = (rename: (name: string) => void = () => {}) => ({
    "GET state": () => ({ body: state() }),
    "GET members": () => ({ body: { members: people, invites: [] } }),
    "POST members/u1/name": (b: unknown) => {
      rename((b as { name: string }).name);
      return { body: { ok: true } };
    },
  });

  it("saves the name shown in this workspace, and the sidebar shows the new name for the signed-in person", async () => {
    const calls = fakeApi(
      routes((name) => {
        people[0].displayName = name;
        people[0].name = name;
      }),
    );
    open("members");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Edit name" }));
    await user.type(screen.getByLabelText("Name in this workspace"), "Captain");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(sidebar()).getByText("Captain")).toBeTruthy());
    expect(calls.find((c) => c.method === "POST")).toMatchObject({
      path: "members/u1/name",
      body: { name: "Captain" },
    });
    expect(screen.queryByLabelText("Name in this workspace")).toBeNull(); // the form closes
  });

  it("shows the refusal beside the form and keeps it open", async () => {
    const calls = fakeApi({
      ...routes(),
      "POST members/u1/name": { status: 400, body: { error: "A name is at most 60 characters." } },
    });
    open("members");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Edit name" }));
    await user.type(screen.getByLabelText("Name in this workspace"), "x");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe("A name is at most 60 characters.");
    expect(screen.getByLabelText("Name in this workspace")).toBeTruthy();
    expect(calls.filter((c) => c.path === "state")).toHaveLength(1); // nothing changed: no refresh
  });
});

describe("Members: nobody yet", () => {
  // an instance admin can open a workspace that has no members: they aren't listed themselves
  it("says so instead of an empty table, and offers the invite", async () => {
    fakeApi({
      "GET state": () => ({ body: { ...state(), instanceAdmin: true } }),
      "GET members": () => ({ body: { members: [], invites: [] } }),
    });
    open("members");
    expect(await screen.findByText(/^No members yet\./)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Invite someone" }));
    expect(screen.getByLabelText("Their email")).toBeTruthy();
  });
});

describe("Connections: a Bluesky app password", () => {
  it("asks for the handle and an app password, not a token", async () => {
    const calls = fakeApi({
      "GET state": () => ({ body: state() }),
      "GET connections": () => ({
        body: {
          connections: [],
          appsReady: [],
          kinds: [
            {
              provider: "bluesky-atproto",
              kind: "token",
              label: "Bluesky (app password)",
              platform: "bluesky",
              pasteToken: true,
              docs: "site/docs/bluesky.md",
              canPaste: true,
            },
          ],
        },
      }),
      "POST connect/bluesky-atproto/paste": () => ({
        body: { label: "@demo_travel.bsky.social", accounts: [{ id: "demo_travel-bsky-social", created: true }] },
      }),
    });
    open("connections");
    const user = userEvent.setup();
    expect(await screen.findByText("Paste the handle and an app password.")).toBeTruthy();
    expect(screen.queryByText("Sign in with the account and allow access.")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Paste the app password" }));
    const field = screen.getByLabelText(/handle:app-password/);
    expect(screen.queryByText(/60 days/)).toBeNull();
    await user.type(field, "demo_travel.bsky.social:aaaa-bbbb-cccc-dddd");
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByText(/Connected @demo_travel.bsky.social/)).toBeTruthy();
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({
      value: "demo_travel.bsky.social:aaaa-bbbb-cccc-dddd",
    });
  });
});

describe("Media: Google Drive's root folder", () => {
  const stores = (drive?: { root?: { id: string; name: string } }) => ({
    body: {
      stores: drive
        ? [
            {
              kind: "drive",
              default: true,
              settings: drive.root ? { root: drive.root } : {},
              hasCredentials: true,
              status: "ok",
              lastError: null,
              lastCheckedAt: null,
              waitingApprovals: 0,
            },
          ]
        : [],
      offered: ["drive", "s3"],
      googleApp: true,
      encryptionKeySet: true,
    },
  });
  const admin = () => ({ body: { ...state(), instanceAdmin: true } });
  // the start's answer is where the browser goes: Google, which a test doesn't visit
  const assign = vi.fn();
  beforeEach(() => {
    assign.mockReset();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
  });

  it("connects a new Drive with the root folder typed", async () => {
    const calls = fakeApi({
      "GET state": admin,
      "GET media-stores": stores(),
      "POST media-stores/drive/start": { body: { url: "https://accounts.google.com/o/oauth2/v2/auth?x=1" } },
    });
    open("media");
    await userEvent.type(await screen.findByLabelText(/^Root folder/), "bongsu-media");
    await userEvent.click(screen.getByRole("button", { name: "Connect Google Drive" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://accounts.google.com/o/oauth2/v2/auth?x=1"));
    expect(calls.find((c) => c.path === "media-stores/drive/start")?.body).toEqual({ root: "bongsu-media" });
  });

  it("asks for the root folder before connecting: an empty field says why and sends nothing", async () => {
    const calls = fakeApi({ "GET state": admin, "GET media-stores": stores() });
    open("media");
    const field = await screen.findByLabelText(/^Root folder \(required\)/);
    expect(field.getAttribute("placeholder")).toBeNull(); // no grey example that reads like a value
    const connect = screen.getByRole("button", { name: "Connect Google Drive" });
    expect(connect.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(connect);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Type the root folder first/);
    expect(calls.some((c) => c.path === "media-stores/drive/start")).toBe(false);
    expect(assign).not.toHaveBeenCalled();
    await userEvent.type(field, "bongsu-media");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(connect.getAttribute("aria-disabled")).toBe("false");
  });

  it("says Saving… while the root folder is saved, and Opening Google… once Connect is clicked", async () => {
    let answer: (r: { body: unknown }) => void = () => {};
    fakeApi({
      "GET state": admin,
      "GET media-stores": stores({ root: { id: "f1", name: "bongsu-media" } }),
      "POST media-stores/drive/root": () => new Promise((resolve) => (answer = resolve)),
      "POST media-stores/drive/start": { body: { url: "https://accounts.google.com/o/oauth2/v2/auth?x=3" } },
    });
    open("media");
    const field = await screen.findByLabelText(/^Root folder/);
    await userEvent.clear(field);
    await userEvent.type(field, "other");
    await userEvent.click(screen.getByRole("button", { name: "Save the root folder" }));
    expect((await screen.findByRole("button", { name: "Saving…" })).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("button", { name: "Connect again" }).getAttribute("aria-disabled")).toBe("true");
    answer({ body: { saved: true, settings: { root: { id: "f2", name: "other" } } } });
    await userEvent.click(await screen.findByRole("button", { name: "Connect again" }));
    expect(await screen.findByRole("button", { name: "Opening Google…" })).toBeTruthy();
  });

  it("shows a connected Drive's root, and connects again keeping it", async () => {
    const calls = fakeApi({
      "GET state": admin,
      "GET media-stores": stores({ root: { id: "f1", name: "bongsu-media" } }),
      "POST media-stores/drive/root": { body: { saved: true, settings: { root: { id: "f2", name: "other" } } } },
      "POST media-stores/drive/start": { body: { url: "https://accounts.google.com/o/oauth2/v2/auth?x=2" } },
    });
    open("media");
    const field = await screen.findByLabelText(/^Root folder/);
    expect(field).toHaveProperty("value", "bongsu-media");
    expect(screen.getByText(/each workspace's folder in bongsu-media/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Connect again" }));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(calls.find((c) => c.path === "media-stores/drive/start")?.body).toEqual({}); // the saved root stays
  });

  it("saves another root folder for a connected Drive", async () => {
    const calls = fakeApi({
      "GET state": admin,
      "GET media-stores": stores({ root: { id: "f1", name: "bongsu-media" } }),
      "POST media-stores/drive/root": { body: { saved: true, settings: { root: { id: "f2", name: "other" } } } },
    });
    open("media");
    const field = await screen.findByLabelText(/^Root folder/);
    await userEvent.clear(field);
    await userEvent.type(field, "other");
    await userEvent.click(screen.getByRole("button", { name: "Save the root folder" }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === "media-stores/drive/root")?.body).toEqual({ root: "other" }),
    );
  });
});

describe("Workspaces: a new workspace's admin", () => {
  const routes = (made: (body: unknown) => { body: unknown }) => ({
    "GET state": () => ({ body: { ...state(), instanceAdmin: true } }),
    "GET workspaces": { body: { workspaces: [] } },
    "GET scheduler": { status: 500, body: { error: "not needed here" } },
    "GET users": {
      body: {
        users: [
          { id: "u1", email: "ada@example.com", name: "Ada" },
          { id: "u2", email: "ben@example.com", name: "Ben" },
        ],
      },
    },
    "POST workspaces": made,
  });

  it("picks an account on the instance: no radios, the account is sent, and it's its admin right away", async () => {
    const calls = fakeApi(routes(() => ({ body: { id: "w2", admin: "u2" } })));
    open("workspaces");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Create a workspace" }));
    expect(screen.queryByRole("radio")).toBeNull();
    const picker = screen.getByLabelText("Its admin") as HTMLSelectElement;
    // me first, then the other accounts (not me twice), then someone new
    await waitFor(() =>
      expect([...picker.options].map((o) => o.textContent)).toEqual([
        "Me",
        "Ben (ben@example.com)",
        "Someone new: invite them by email",
      ]),
    );
    await user.type(screen.getByLabelText("Name"), "Demo Running");
    await user.selectOptions(picker, "ben@example.com");
    await user.click(screen.getByRole("button", { name: "Create the workspace" }));
    expect(await screen.findByText("Demo Running is ready: ben@example.com is its admin.")).toBeTruthy();
    expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({
      name: "Demo Running",
      admin: "ben@example.com",
    });
  });

  it("invites someone new by email and shows their link", async () => {
    const calls = fakeApi(routes(() => ({ body: { id: "w2", invite: { url: "https://bongsu.example.com/i/x" } } })));
    open("workspaces");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Create a workspace" }));
    await user.type(screen.getByLabelText("Name"), "Client");
    await user.selectOptions(screen.getByLabelText("Its admin"), "new");
    await user.type(screen.getByLabelText("Their email"), " New@Example.com ");
    await user.click(screen.getByRole("button", { name: "Create the workspace" }));
    const shown = await screen.findByRole("dialog", { name: "Invite link for new@example.com" });
    expect(shown.textContent).toContain("They join as an admin with it");
    expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({ admin: "new@example.com" });
  });
});

describe("the admin dashboard", () => {
  const routes = (s: object) => ({
    "GET state": { body: { ...state(), ...s } },
    "GET overview": { status: 500, body: { error: "not needed here" } },
    "GET workspaces": { body: { workspaces: [] } },
    "GET scheduler": { status: 500, body: { error: "not needed here" } },
    "GET oauth-apps": { body: { apps: [], encryptionKeySet: true } },
  });
  const nav = () => within(sidebar().querySelector("nav[aria-label='Sections']") as HTMLElement);
  const heading = (name: string) => screen.findByRole("heading", { level: 1, name });

  it("is a link at the bottom of an instance admin's sidebar, and the way back returns to the workspace", async () => {
    fakeApi(routes({ instanceAdmin: true }));
    open("");
    const user = userEvent.setup();
    await heading("Overview");
    // the workspace's sidebar has none of the instance's pages
    expect(nav().queryByRole("link", { name: "Workspaces" })).toBeNull();
    expect(nav().queryByRole("link", { name: "OAuth apps" })).toBeNull();
    await user.click(within(sidebar()).getByRole("link", { name: "Admin dashboard" }));
    await heading("Workspaces");
    expect(location.pathname).toBe("/dashboard/admin/workspaces");
    expect(
      nav()
        .getAllByRole("link")
        .map((a) => a.textContent),
    ).toEqual(["Workspaces", "Media", "OAuth apps", "Audit"]);
    await user.click(within(sidebar()).getByRole("link", { name: "Back to Demo Travel" }));
    await heading("Overview");
    expect(location.pathname).toBe("/dashboard/");
  });

  it("sends anyone else who opens one of its pages back to their workspace, with no link to it", async () => {
    fakeApi(routes({ instanceAdmin: false }));
    open("admin/workspaces");
    await heading("Overview");
    // the redirect is an effect after the first render: wait for it rather than read the path at once
    await waitFor(() => expect(location.pathname).toBe("/dashboard/"));
    expect(within(sidebar()).queryByRole("link", { name: "Admin dashboard" })).toBeNull();
  });

  it("moves a page's old path (a link already sent) to the admin dashboard's", async () => {
    fakeApi(routes({ instanceAdmin: true }));
    open("apps");
    await heading("OAuth apps");
    expect(location.pathname).toBe("/dashboard/admin/apps");
  });

  it("Creator view opens the app in this workspace", async () => {
    fakeApi(routes({}));
    open("");
    await heading("Overview");
    expect(within(sidebar()).getByRole("link", { name: "Creator view" }).getAttribute("href")).toBe("/?w=w1");
  });

  it("has no Creator view link for an instance admin in no workspace", async () => {
    fakeApi(routes({ instanceAdmin: true, noWorkspace: true, workspace: null, workspaces: [], role: null }));
    open("");
    await heading("Workspaces");
    expect(within(sidebar()).queryByRole("link", { name: "Creator view" })).toBeNull();
  });

  it("is where an instance admin in no workspace is, with their devices", async () => {
    fakeApi(routes({ instanceAdmin: true, noWorkspace: true, workspace: null, workspaces: [], role: null }));
    open("");
    await heading("Workspaces");
    expect(
      nav()
        .getAllByRole("link")
        .map((a) => a.textContent),
    ).toEqual(["Workspaces", "Media", "OAuth apps", "Audit", "Devices & passkeys"]);
    // no workspace to go back to
    expect(within(sidebar()).queryByRole("navigation", { name: "Dashboards" })).toBeNull();
  });
});

describe("Workspaces: a workspace's detail page (#140)", () => {
  const detail = {
    workspace: { id: "b", name: "Demo Running", mediaFolder: "demo-running", createdAt: 1761000000, archivedAt: null },
    members: [
      { userId: "u2", email: "bob@example.com", name: "Bob", role: "admin" },
      { userId: "u3", email: "eda@example.com", name: null, role: "editor" },
    ],
    invites: [{ id: "inv1", email: "new@example.com", role: "creator", expiresAt: 1762000000, copyable: true }],
    connections: [{ id: "c1", provider: "composio", label: "Instagram", status: "ok" }],
    accounts: [
      { id: "demo_running", platform: "instagram", handle: "demo_running", status: "active", connection: "c1" },
    ],
  };

  it("opens from a workspace's name: people with roles, pending invites marked, connections read-only", async () => {
    const calls = fakeApi({
      "GET state": () => ({ body: { ...state(), instanceAdmin: true } }),
      "GET overview": { status: 500, body: { error: "not needed here" } },
      "GET workspaces": {
        body: {
          workspaces: [
            { id: "b", name: "Demo Running", members: 2, accounts: 1, createdAt: 1761000000, archivedAt: null },
          ],
        },
      },
      "GET users": { body: { users: [] } },
      "GET scheduler": { status: 500, body: { error: "not needed here" } },
      "GET workspaces/b": { body: detail },
      "POST workspaces/b/invites/inv1/link": { body: { url: "https://bongsu.example.com/invite#t" } },
    });
    open("admin/workspaces");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: "Demo Running" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Demo Running" })).toBeTruthy();
    expect(location.pathname).toBe("/dashboard/admin/workspaces/b");
    const people = (await screen.findByRole("heading", { name: "People" })).closest(".ds-card") as HTMLElement;
    const rows = within(people)
      .getAllByRole("row")
      .slice(1)
      .map((r) => [...r.querySelectorAll("td")].slice(0, 3).map((td) => td.textContent));
    expect(rows).toEqual([
      ["Bobbob@example.com", "Admin", "Member"],
      ["eda@example.com", "Editor", "Member"],
      ["new@example.com", "Creator", expect.stringMatching(/^Invited, until /)],
    ]);
    const accounts = screen.getByRole("heading", { name: "Connected accounts" }).closest(".ds-card") as HTMLElement;
    expect(within(accounts).getByText("demo_running")).toBeTruthy();
    expect(within(accounts).getByText("Instagram")).toBeTruthy();
    await user.click(within(people).getByRole("button", { name: "Copy link" }));
    expect(await screen.findByText("https://bongsu.example.com/invite#t")).toBeTruthy();
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual(["workspaces/b/invites/inv1/link"]);
    await user.click(screen.getByRole("link", { name: "← All workspaces" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Workspaces" })).toBeTruthy();
    expect(location.pathname).toBe("/dashboard/admin/workspaces");
  });
});

describe("Workspaces: the instance admins (#139)", () => {
  it("lists who runs the instance, removes one and makes another, after a confirm", async () => {
    let users = [
      { id: "u1", email: "ada@example.com", name: "Ada", instanceAdmin: true },
      { id: "u2", email: "eda@example.com", name: "Eda", instanceAdmin: true },
      { id: "u3", email: "bob@example.com", name: null, instanceAdmin: false },
    ];
    const calls = fakeApi({
      "GET state": () => ({ body: { ...state(), instanceAdmin: true } }),
      "GET overview": { status: 500, body: { error: "not needed here" } },
      "GET workspaces": { body: { workspaces: [] } },
      "GET scheduler": { status: 500, body: { error: "not needed here" } },
      "GET users": () => ({ body: { users } }),
      "POST instance-admins": (b: unknown) => {
        const { userId, on } = b as { userId: string; on: boolean };
        users = users.map((u) => (u.id === userId ? { ...u, instanceAdmin: on } : u));
        return { body: { userId, instanceAdmin: on } };
      },
    });
    open("admin/workspaces");
    const user = userEvent.setup();
    const card = (await screen.findByRole("heading", { name: "Instance admins" })).closest(".ds-card") as HTMLElement;
    const rows = async () =>
      (await within(card).findAllByRole("row")).slice(1).map((r) => r.querySelector("td")?.textContent);
    expect(await rows()).toEqual(["Ada (ada@example.com) (you)", "Eda (eda@example.com)"]);
    const eda = within(card).getByText("Eda (eda@example.com)").closest("tr") as HTMLElement;
    await user.click(within(eda).getByRole("button", { name: "Remove instance admin" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove instance admin" }));
    expect(await screen.findByText("Eda (eda@example.com) is no longer an instance admin.")).toBeTruthy();
    await user.selectOptions(within(card).getByLabelText("Make someone an instance admin"), "u3");
    await user.click(within(card).getByRole("button", { name: "Make instance admin" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Make instance admin" }));
    await waitFor(async () => expect(await rows()).toEqual(["Ada (ada@example.com) (you)", "bob@example.com"]));
    expect(calls.filter((c) => c.method === "POST").map((c) => c.body)).toEqual([
      { userId: "u2", on: false },
      { userId: "u3", on: true },
    ]);
  });
});

describe("Accounts: a card per account, with its platform's settings", () => {
  const account = (id: string, platform: string, more: object) => ({
    id,
    platform,
    handle: id,
    name: id,
    status: "active",
    connection: { id: `c-${id}`, provider: platform, label: `@${id}`, status: "ok" },
    trialReels: null,
    captionRules: null,
    youtube: null,
    followUp: null,
    ...more,
  });
  const rules = { hashtagMax: 5, foldChars: 125, languageChecks: true };
  const platform = (id: string, name: string, plural: string) => ({
    id,
    name,
    accountNoun: "account",
    formats: [{ format: "x", plural }],
    features: { comments: true, commentOnExisting: id === "youtube" },
  });
  const routes = {
    "GET state": () => ({ body: state() }),
    "GET accounts": () => ({
      body: {
        platforms: [
          platform("instagram", "Instagram", "Reels"),
          platform("youtube", "YouTube", "Videos"),
          platform("bluesky", "Bluesky", "Posts"),
        ],
        accounts: [
          account("demo_travel", "instagram", {
            trialReels: { eligible: false, on: false },
            captionRules: { ...rules, defaults: rules },
          }),
          account("demo_vlogs", "youtube", { youtube: { madeForKids: null, category: null } }),
          account("demo_running", "bluesky", {}),
        ],
      },
    }),
  };
  const card = async (name: string) =>
    (await screen.findByRole("heading", { name: new RegExp(`^${name}`) })).closest(".ds-card") as HTMLElement;

  it("shows each platform its own settings only", async () => {
    fakeApi(routes);
    open("accounts");
    const instagram = within(await card("demo_travel"));
    // below Instagram's minimum: said, but still the owner's to turn on
    const trial = instagram.getByLabelText(/^Trial Reels by default/) as HTMLInputElement;
    expect(trial.disabled).toBe(false);
    expect(instagram.getByText(/Instagram asks for 200 followers/)).toBeTruthy();
    expect(instagram.getByLabelText("Hashtags max")).toBeTruthy();
    expect(instagram.queryByLabelText("Category")).toBeNull();
    const youtube = within(await card("demo_vlogs"));
    expect(youtube.getByLabelText("Category")).toBeTruthy();
    expect(youtube.getByLabelText(/^Made for kids/)).toBeTruthy();
    expect(youtube.queryByLabelText("Hashtags max")).toBeNull();
    const bluesky = within(await card("demo_running"));
    expect(bluesky.getByText("Posts")).toBeTruthy();
    expect(bluesky.queryByRole("checkbox")).toBeNull();
  });

  it("saves a follow-up rule whole, offers Comment on YouTube only, and turns it off", async () => {
    const calls = fakeApi({ ...routes, "POST accounts/demo_travel": { body: { updated: true } } });
    open("accounts");
    const user = userEvent.setup();
    const travel = within(await card("demo_travel"));
    expect(Array.from((travel.getByLabelText("Action") as HTMLSelectElement).options).map((o) => o.text)).toEqual([
      "Repost",
    ]);
    expect(
      Array.from((within(await card("demo_vlogs")).getByLabelText("Action") as HTMLSelectElement).options).map(
        (o) => o.text,
      ),
    ).toEqual(["Repost", "Comment"]);
    await user.type(travel.getByLabelText("Threshold"), "10000");
    await user.selectOptions(travel.getByLabelText("Repost to"), "demo_running");
    await user.click(travel.getByRole("button", { name: "Save rule" }));
    await waitFor(() =>
      expect(calls.filter((c) => c.method === "POST").map((c) => c.body)).toEqual([
        { followUp: { metric: "views", threshold: 10000, withinHours: 48, action: "repost", to: "demo_running" } },
      ]),
    );
  });

  it("turns a saved follow-up rule off", async () => {
    const saved = { metric: "likes", threshold: 50, withinHours: 24, action: "repost", to: "demo_running" };
    const calls = fakeApi({
      ...routes,
      "GET accounts": () => {
        const r = routes["GET accounts"]().body;
        return {
          body: { ...r, accounts: r.accounts.map((a) => (a.id === "demo_travel" ? { ...a, followUp: saved } : a)) },
        };
      },
      "POST accounts/demo_travel": { body: { updated: true } },
    });
    open("accounts");
    const user = userEvent.setup();
    await user.click(within(await card("demo_travel")).getByRole("button", { name: "Turn off" }));
    await waitFor(() =>
      expect(calls.filter((c) => c.method === "POST").map((c) => c.body)).toEqual([{ followUp: null }]),
    );
  });

  it("saves one setting at a time, and shows a refusal in that account's card, with the saved value back", async () => {
    const calls = fakeApi({
      ...routes,
      "POST accounts/demo_travel": { body: { updated: true } },
      "POST accounts/demo_vlogs": { status: 409, body: { error: "Not now." } },
    });
    open("accounts");
    const user = userEvent.setup();
    await user.type(within(await card("demo_travel")).getByLabelText("Hashtags max"), "3");
    await user.tab();
    await user.click(within(await card("demo_travel")).getByLabelText(/^Trial Reels by default/));
    const category = within(await card("demo_vlogs")).getByLabelText("Category") as HTMLSelectElement;
    await user.selectOptions(category, "Music");
    expect((await within(await card("demo_vlogs")).findByRole("alert")).textContent).toBe("Not now.");
    expect(category.selectedOptions[0].text).toBe("People & Blogs");
    expect(within(await card("demo_travel")).queryByRole("alert")).toBeNull();
    expect(calls.filter((c) => c.method === "POST").map((c) => c.body)).toEqual([
      { captionRules: { hashtagMax: 3 } },
      { trialReels: true },
      { youtube: { category: "10" } },
    ]);
  });

  it("says whether the connection goes with the account, and where to connect one that has none", async () => {
    const shared = { id: "c-shared", provider: "instagram", label: "Shared", status: "ok" };
    const off = { status: "disabled" };
    fakeApi({
      ...routes,
      "GET accounts": {
        body: {
          platforms: [],
          accounts: [
            account("demo_travel", "instagram", { ...off, connection: shared }),
            account("demo_cycling", "instagram", { ...off, connection: shared }),
            account("demo_vlogs", "youtube", off),
            account("demo_running", "instagram", { ...off, connection: null }),
          ],
        },
      },
      "GET connections": { body: { connections: [], appsReady: [], kinds: [] } },
    });
    open("accounts");
    const user = userEvent.setup();
    const asked = async (name: string) => {
      await user.click(within(await card(name)).getByRole("button", { name: "Remove" }));
      const text = screen.getByRole("dialog").textContent ?? "";
      await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
      return text;
    };
    expect(await asked("demo_travel")).toContain("Its connection stays");
    expect(await asked("demo_vlogs")).toContain("Its connection goes too");
    expect(await asked("demo_running")).not.toContain("connection");
    const none = within(await card("demo_running"));
    expect(none.getByText("Not connected.")).toBeTruthy();
    await user.click(none.getByRole("button", { name: "Connections" }));
    expect(location.pathname).toBe("/dashboard/connections");
  });

  it("Connections links each account to its card, and removes only a connection without accounts", async () => {
    const connection = (id: string, accounts: string[]) => ({
      id,
      provider: "instagram",
      label: id,
      status: "ok",
      expires_at: null,
      last_error: null,
      last_checked_at: null,
      accounts,
    });
    fakeApi({
      ...routes,
      "GET connections": {
        body: {
          connections: [connection("used", ["demo_travel", "demo_running"]), connection("left", [])],
          appsReady: [],
          kinds: [],
        },
      },
    });
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    open("connections");
    const row = async (name: string) => within((await screen.findByText(name)).closest("tr") as HTMLElement);
    expect((await row("used")).queryByRole("button", { name: "Remove" })).toBeNull();
    expect((await row("left")).getByRole("button", { name: "Remove" })).toBeTruthy();
    await userEvent.setup().click((await row("used")).getByRole("button", { name: "demo_running" }));
    const target = await card("demo_running");
    expect(location.pathname + location.hash).toBe("/dashboard/accounts#account-demo_running");
    await waitFor(() => expect(scrolled.mock.contexts).toContain(target));
  });

  it("keeps a category that isn't in the list, by its number", async () => {
    const vlogs = account("demo_vlogs", "youtube", { youtube: { madeForKids: null, category: "43" } });
    fakeApi({ ...routes, "GET accounts": { body: { platforms: [], accounts: [vlogs] } } });
    open("accounts");
    const category = within(await card("demo_vlogs")).getByLabelText("Category") as HTMLSelectElement;
    expect(category.selectedOptions[0].text).toBe("Category 43");
  });
});

describe("Videos: search, filters and order", () => {
  const video = (id: string, title: string, short: boolean, status: string, day: string | null) => ({
    id,
    title,
    short,
    status,
    when: day && `${day} 18:00`,
    when_at: day && `${day}T09:00:00Z`,
    url: `https://youtu.be/${id}`,
  });
  const videos = [
    video("v1", "Night market", true, "scheduled", "2026-12-20"),
    video("v2", "Café tour", false, "public", "2026-12-04"),
    video("v3", "Old café", true, "public", "2026-11-30"),
    video("v4", "Draft cut", false, "private", null),
  ];
  let older: typeof videos = [];
  const list = () => ({
    channels: [{ id: "c1", name: "Demo channel", videos: [...videos, ...older], older: !older.length }],
    warnings: [],
  });
  const titles = () => screen.queryAllByRole("link", { name: /market|caf|cut/i }).map((a) => a.textContent);
  beforeEach(() => {
    older = [];
    fakeApi({
      "GET state": () => ({ body: state() }),
      "GET videos": () => ({ body: list() }),
      "GET videos?older=c1": () => {
        older = [video("v5", "First café", false, "public", "2026-03-02")];
        return { body: list() };
      },
    });
    open("videos");
  });

  it("loads older videos of a channel, and says how far back the list goes", async () => {
    expect(await screen.findByText("Listed back to 2026-11-30.")).toBeTruthy();
    await userEvent.setup().click(screen.getByRole("button", { name: "Load older" }));
    expect(await screen.findByRole("link", { name: "First café" })).toBeTruthy();
    // nothing older is left
    expect(screen.queryByRole("button", { name: "Load older" })).toBeNull();
  });

  it("finds by title whatever the case and accents, with the kind and the state", async () => {
    const user = userEvent.setup();
    const search = await screen.findByLabelText("Search by title");
    expect(titles()).toEqual(["Night market", "Café tour", "Old café", "Draft cut"]);
    await user.type(search, "CAFE");
    expect(titles()).toEqual(["Café tour", "Old café"]);
    await user.selectOptions(screen.getByLabelText("Kind"), "Short");
    expect(titles()).toEqual(["Old café"]);
    await user.selectOptions(screen.getByLabelText("State"), "scheduled");
    expect(screen.getByText("No videos match.")).toBeTruthy();
    await user.clear(search);
    expect(titles()).toEqual(["Night market"]);
  });

  it("turns the order around from the Published column, a video without a date last either way", async () => {
    const user = userEvent.setup();
    const sort = await screen.findByRole("button", { name: "Published" });
    expect(sort.closest("th")?.getAttribute("aria-sort")).toBe("descending");
    await user.click(sort);
    expect(sort.closest("th")?.getAttribute("aria-sort")).toBe("ascending");
    expect(titles()).toEqual(["Old café", "Café tour", "Night market", "Draft cut"]);
    await user.click(sort);
    expect(titles()).toEqual(["Night market", "Café tour", "Old café", "Draft cut"]);
  });
});

describe("the guides, on the project's site", () => {
  const site = "https://nyt87.github.io/bongsu/docs/";
  afterEach(() => vi.restoreAllMocks());

  it("a guide's link opens its public page in a new tab", async () => {
    fakeApi({
      "GET state": () => ({ body: state() }),
      "GET connections": {
        body: {
          connections: [],
          appsReady: ["google"],
          kinds: [
            {
              provider: "youtube",
              kind: "oauth2",
              label: "YouTube",
              platform: "youtube",
              app: "google",
              docs: "site/docs/youtube.md",
            },
          ],
        },
      },
    });
    open("connections");
    const link = await screen.findByRole("link", { name: "Setup guide" });
    expect([link.getAttribute("href"), link.getAttribute("target")]).toEqual([`${site}youtube/`, "_blank"]);
  });

  it.each([
    ["docs/youtube#quota", `${site}youtube/#quota`],
    ["docs/README", site],
    ["docs", site],
    ["docs/%2F%2Fexample.com", site],
  ])("an old link, /dashboard/%s, goes on to the public page", async (path, to) => {
    fakeApi({ "GET state": () => ({ body: state() }) });
    const replace = vi.spyOn(location, "replace").mockImplementation(() => {});
    open(path);
    expect((await screen.findByRole("link", { name: to })).getAttribute("href")).toBe(to);
    expect(replace).toHaveBeenCalledWith(to);
  });
});

describe("a link from the app (?w=)", () => {
  // the server's session: where the dashboard was last, until the switch moves it
  let current: string;
  const names: Record<string, string> = { w1: "Demo Travel", w2: "Demo Running" };
  const routes = (over: object = {}) => ({
    "GET state": () => ({
      body: {
        ...state(),
        ...over,
        workspace: { id: current, name: names[current], iconUrl: null },
        workspaces: Object.entries(names).map(([id, name]) => ({ id, name, role: "admin", iconUrl: null })),
      },
    }),
    "POST session/workspace": (b: unknown) => {
      current = (b as { id: string }).id;
      return { body: { ok: true, id: current } };
    },
  });
  beforeEach(() => {
    current = "w1";
  });
  const switches = (calls: { method: string; path: string }[]) =>
    calls.filter((c) => c.path === "session/workspace").length;

  it("opens the workspace the app was in, on the page the link names, and takes it off the address", async () => {
    const calls = fakeApi(routes());
    open("start?w=w2");
    expect(await screen.findByRole("button", { name: "Workspace: Demo Running. Switch workspace" })).toBeTruthy();
    expect(location.pathname + location.search).toBe("/dashboard/start");
    expect(switches(calls)).toBe(1);
  });

  it("doesn't switch when the dashboard is there already", async () => {
    const calls = fakeApi(routes());
    open("?w=w1");
    expect(await screen.findByRole("button", { name: "Workspace: Demo Travel. Switch workspace" })).toBeTruthy();
    expect(switches(calls)).toBe(0);
  });

  it("says so when the person can't open it, and stays where the dashboard was", async () => {
    fakeApi({
      ...routes(),
      "POST session/workspace": { status: 403, body: { error: "you can't open that workspace" } },
    });
    open("?w=w2");
    expect((await screen.findByText(/You can't open that workspace here/)).getAttribute("role")).toBe("alert");
    expect(screen.getByRole("button", { name: "Workspace: Demo Travel. Switch workspace" })).toBeTruthy();
  });

  it("signed out, waits for the sign-in before switching", async () => {
    const calls = fakeApi(routes({ signedIn: false, user: null }));
    open("?w=w2");
    expect(await screen.findByRole("heading", { name: /sign in/i })).toBeTruthy();
    expect(switches(calls)).toBe(0);
    // signed in: the state is loaded again, as after the passkey
    const after = fakeApi(routes());
    dispatchEvent(new Event("bongsu:state-stale"));
    expect(await screen.findByRole("button", { name: "Workspace: Demo Running. Switch workspace" })).toBeTruthy();
    expect(switches(after)).toBe(1);
  });
});

describe("the workspace switcher", () => {
  const two = () => ({
    ...state(),
    workspaces: [
      { id: "w1", name: ws.name, role: "admin", iconUrl: null },
      { id: "w2", name: "Demo Running", role: "editor", iconUrl: "/icons/w2.png" },
    ],
  });
  const routes = (s: object) => ({
    "GET state": { body: s },
    "GET overview": { status: 500, body: { error: "not needed here" } },
    "POST session/workspace": { body: { id: "w2" } },
  });
  const assign = vi.fn();
  beforeEach(() => {
    assign.mockReset();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
  });

  it("with one workspace, is its token: a placeholder image (not the app's mark), the name and the role, no menu", async () => {
    fakeApi(routes(state()));
    open("");
    const token = (await screen.findByText("Demo Travel", { selector: ".ws-name" })).closest(
      ".ws-token",
    ) as HTMLElement;
    expect(token.tagName).toBe("DIV");
    expect(within(token).getByText("admin")).toBeTruthy();
    expect(token.querySelector("span.ws-avatar")).not.toBeNull();
    expect(sidebar().querySelector("img[src='/favicon.svg']")).toBeNull();
    expect(token.querySelector(".ws-chevrons")).toBeNull();
  });

  it("with several, opens a menu that checks the current one, and picking another switches to it", async () => {
    const calls = fakeApi(routes(two()));
    open("");
    const user = userEvent.setup();
    const token = await screen.findByRole("button", { name: "Workspace: Demo Travel. Switch workspace" });
    expect(token.getAttribute("aria-expanded")).toBe("false");
    await user.click(token);
    const menu = screen.getByRole("menu", { name: "Workspaces" });
    const items = within(menu).getAllByRole("menuitemradio");
    expect(items.map((i) => [i.textContent, i.getAttribute("aria-checked")])).toEqual([
      ["Demo Traveladmin", "true"],
      ["Demo Runningeditor", "false"],
    ]);
    // the keyboard starts in the search
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Find a workspace" })),
    );
    expect(items[1].querySelector("img.ws-avatar")?.getAttribute("src")).toBe("/icons/w2.png");
    await user.click(items[1]);
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard/"));
    expect(calls.find((c) => c.method === "POST")).toEqual({
      method: "POST",
      path: "session/workspace",
      body: { id: "w2" },
    });
  });

  it("moves with the arrow keys from the search into the list and back, and Escape closes it", async () => {
    fakeApi(routes(two()));
    open("");
    const user = userEvent.setup();
    const token = await screen.findByRole("button", { name: /Switch workspace/ });
    token.focus();
    await user.keyboard("{ArrowDown}");
    const search = screen.getByRole("searchbox", { name: "Find a workspace" });
    await waitFor(() => expect(document.activeElement).toBe(search));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitemradio");
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(items[0]);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(items[1]);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(items[0]);
    // up from the first workspace: back to the search
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(search);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(token);
    expect(assign).not.toHaveBeenCalled();
  });

  it("filters the list as you type, ignoring case and accents, and says so when nothing matches", async () => {
    const three = {
      ...two(),
      workspaces: [...two().workspaces, { id: "w3", name: "Café Crew", role: "admin", iconUrl: null }],
    };
    fakeApi(routes(three));
    open("");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Switch workspace/ }));
    const names = () =>
      within(screen.getByRole("menu"))
        .getAllByRole("menuitemradio")
        .map((i) => i.querySelector(".ws-name")?.textContent);
    expect(names()).toEqual(["Demo Travel", "Demo Running", "Café Crew"]);
    await user.keyboard("RUN");
    expect(names()).toEqual(["Demo Running"]);
    await user.clear(screen.getByRole("searchbox"));
    await user.keyboard("cafe");
    expect(names()).toEqual(["Café Crew"]);
    await user.keyboard("zzz");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("No workspace matches “cafezzz”.");
  });

  it("Enter in the search picks the first match", async () => {
    const calls = fakeApi(routes(two()));
    open("");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Switch workspace/ }));
    await user.keyboard("running{Enter}");
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard/"));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ id: "w2" });
  });

  it("opens with ⌘K or Ctrl+K, the search focused and empty", async () => {
    fakeApi(routes(two()));
    open("");
    const user = userEvent.setup();
    await screen.findByRole("button", { name: /Switch workspace/ });
    await user.keyboard("{Control>}k{/Control}");
    const search = await screen.findByRole("searchbox", { name: "Find a workspace" });
    await waitFor(() => expect(document.activeElement).toBe(search));
    await user.keyboard("run{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    await user.keyboard("{Meta>}k{/Meta}");
    await waitFor(() => expect(screen.getByRole("searchbox")).toHaveProperty("value", ""));
    expect(within(screen.getByRole("menu")).getAllByRole("menuitemradio")).toHaveLength(2);
  });

  it("has no shortcut with a single workspace", async () => {
    fakeApi(routes(state()));
    open("");
    const user = userEvent.setup();
    await screen.findByText("Demo Travel", { selector: ".ws-name" });
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("searchbox")).toBeNull();
  });
});

describe("Audit", () => {
  const entry = (id: number, action: string) => ({
    id,
    at: 0,
    actor: "user:u1",
    action,
    target: null,
    detail: null,
    who: "Ada",
  });
  const routes = (s: object) => ({
    "GET state": { body: { ...state(), ...s } },
    "GET workspaces": {
      body: {
        workspaces: [
          { id: "w1", name: "Demo Travel" },
          { id: "w2", name: "Demo Running" },
        ],
      },
    },
    "GET audit": { body: { entries: [entry(3, "settings_save")] } },
    "GET audit?instance=1": { body: { entries: [entry(2, "workspace_create")] } },
    "GET audit?workspace=w2": { body: { entries: [entry(1, "invite_create")] } },
  });

  it("is the workspace's own log in the workspace, with no switch to another", async () => {
    const calls = fakeApi(routes({ instanceAdmin: true }));
    open("audit");
    expect(await screen.findByText("settings save")).toBeTruthy();
    expect(screen.queryByLabelText("Which log")).toBeNull();
    expect(calls.filter((c) => c.path.startsWith("audit")).map((c) => c.path)).toEqual(["audit"]);
  });

  it("reads the instance's log in the admin dashboard, then any workspace's picked there", async () => {
    const calls = fakeApi(routes({ instanceAdmin: true }));
    open("admin/audit");
    // no workspace picked at first: the instance's own log
    expect(await screen.findByText("workspace create")).toBeTruthy();
    const pick = screen.getByLabelText("Workspace") as HTMLSelectElement;
    expect(pick.value).toBe("");
    await waitFor(() => expect(pick.options.length).toBe(3));
    await userEvent.setup().selectOptions(pick, "w2");
    expect(await screen.findByText("invite create")).toBeTruthy();
    expect(screen.queryByText("workspace create")).toBeNull();
    expect(calls.filter((c) => c.path.startsWith("audit")).map((c) => c.path)).toEqual([
      "audit?instance=1",
      "audit?workspace=w2",
    ]);
  });
});

describe("Members: a pending invite's link", () => {
  const invites = [
    { id: "aaaa", email: "later@example.com", role: "editor", expiresAt: 2_000_000_000, copyable: true },
    { id: "bbbb", email: "once@example.com", role: "editor", expiresAt: 2_000_000_000, copyable: false },
  ];

  it("copies a kept link again, and offers nothing for one that wasn't kept", async () => {
    const calls = fakeApi({
      "GET state": () => ({ body: state() }),
      "GET members": () => ({ body: { members: people, invites } }),
      "POST invites/aaaa/link": { body: { url: "https://bongsu.example.com/dashboard/invite/tok" } },
    });
    open("members");
    const user = userEvent.setup();
    const later = (await screen.findByText("later@example.com")).closest("tr") as HTMLElement;
    const once = screen.getByText("once@example.com").closest("tr") as HTMLElement;
    expect(within(once).queryByRole("button", { name: "Copy link" })).toBeNull();
    await user.click(within(later).getByRole("button", { name: "Copy link" }));
    const shown = await screen.findByRole("dialog", { name: "Invite link for later@example.com" });
    expect(within(shown).getByText("https://bongsu.example.com/dashboard/invite/tok")).toBeTruthy();
    // not a new invite: nothing said about email
    expect(screen.queryByText(/emailed to them/)).toBeNull();
    expect(calls.find((c) => c.method === "POST")?.path).toBe("invites/aaaa/link");
  });

  it.each([true, false])("shows a new invite's link in a popup (emailed too: %s)", async (mailed) => {
    fakeApi({
      "GET state": () => ({ body: state() }),
      "GET members": () => ({ body: { members: people, invites: [] } }),
      "POST invites": { body: { url: "https://bongsu.example.com/dashboard/invite/new", mailed } },
    });
    open("members");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Invite someone" }));
    await user.type(screen.getByLabelText("Their email"), "new@example.com");
    await user.click(screen.getByRole("button", { name: "Make the invite link" }));
    const shown = await screen.findByRole("dialog", { name: "Invite link for new@example.com" });
    expect(within(shown).getByText("https://bongsu.example.com/dashboard/invite/new")).toBeTruthy();
    expect(!!within(shown).queryByText("It was emailed to them too.")).toBe(mailed);
    expect(screen.queryByText(/email isn't set up/)).toBeNull();
  });
});

describe("Settings → Media: the workspace's folder", () => {
  const media = (folder: string) => ({
    body: {
      folder,
      stores: [
        {
          id: "drive",
          kind: "drive",
          own: false,
          default: true,
          status: "ok",
          lastError: null,
          lastCheckedAt: null,
          settings: {},
          waitingApprovals: 0,
        },
        {
          id: "s3",
          kind: "s3",
          own: false,
          default: false,
          status: "ok",
          lastError: null,
          lastCheckedAt: null,
          settings: {},
          waitingApprovals: 0,
        },
      ],
      offered: ["drive", "s3"],
      ownGoogleApp: true,
      encryptionKeySet: true,
    },
  });

  it("offers a Drive of the workspace's own only with its own Google app, and points to OAuth apps for it", async () => {
    fakeApi({
      "GET state": () => ({ body: state() }),
      "GET settings/media": () => ({ body: { ...media("demo-travel").body, ownGoogleApp: false } }),
      "GET settings/oauth-apps": { body: { apps: [], encryptionKeySet: true } },
    });
    open("settings/media");
    const user = userEvent.setup();
    await screen.findByLabelText("Folder");
    expect(screen.queryByRole("heading", { name: "Add Google Drive" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Add an S3-compatible bucket" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "OAuth apps" }));
    await waitFor(() => expect(location.pathname).toBe("/dashboard/settings/apps"));
  });

  it("shows Add Google Drive once the workspace has its own Google app", async () => {
    fakeApi({ "GET state": () => ({ body: state() }), "GET settings/media": () => media("demo-travel") });
    open("settings/media");
    expect(await screen.findByRole("heading", { name: "Add Google Drive" })).toBeTruthy();
    expect(screen.queryByText(/first add its own Google app/)).toBeNull();
  });

  it("renames it, and says where it was renamed and where a new one was made", async () => {
    let folder = "demo-travel";
    const calls = fakeApi({
      "GET state": () => ({ body: state() }),
      "GET settings/media": () => media(folder),
      "PUT settings/media/folder": (b) => {
        folder = (b as { folder: string }).folder;
        return { body: { folder, renamed: ["drive"], made: ["s3"], failed: [] } };
      },
    });
    open("settings/media");
    const field = await screen.findByLabelText("Folder");
    await waitFor(() => expect(field).toHaveProperty("value", "demo-travel")); // the saved name, filled in
    expect(screen.getByText(/renames the folder in Google Drive/)).toBeTruthy();
    await userEvent.clear(field);
    await userEvent.type(field, "demo-trips");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText(
        "The media folder is demo-trips. Renamed in Google Drive: its files stay in it. Made new in S3-compatible bucket: files in the old folder stay there.",
      ),
    ).toBeTruthy();
    expect(calls.find((c) => c.path === "settings/media/folder")?.body).toEqual({ folder: "demo-trips" });
  });

  it("says the rename is under way until it's done: the button reads Renaming… and takes no second click", async () => {
    let answer: (r: { body: unknown }) => void = () => {};
    const calls = fakeApi({
      "GET state": () => ({ body: state() }),
      "GET settings/media": () => media("demo-travel"),
      "PUT settings/media/folder": () => new Promise((resolve) => (answer = resolve)),
    });
    open("settings/media");
    const field = await screen.findByLabelText("Folder");
    await waitFor(() => expect(field).toHaveProperty("value", "demo-travel"));
    await userEvent.clear(field);
    await userEvent.type(field, "demo-trips");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const pending = await screen.findByRole("button", { name: "Renaming…" });
    expect(pending.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(pending);
    expect(calls.filter((c) => c.path === "settings/media/folder")).toHaveLength(1);
    answer({ body: { folder: "demo-trips", renamed: ["drive"], made: [], failed: [] } });
    expect(await screen.findByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("shows the refusal of a name a store already has, and keeps the field", async () => {
    fakeApi({
      "GET state": () => ({ body: state() }),
      "GET settings/media": () => media("demo-travel"),
      "PUT settings/media/folder": {
        status: 400,
        body: { error: "Google Drive already has a folder named taken: pick a name it doesn't use" },
      },
    });
    open("settings/media");
    const field = await screen.findByLabelText("Folder");
    await waitFor(() => expect(field).toHaveProperty("value", "demo-travel"));
    await userEvent.clear(field);
    await userEvent.type(field, "taken");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/already has a folder named taken/);
    expect(field).toHaveProperty("value", "taken");
  });
});

describe("You: the person's own page", () => {
  const me = {
    email: "ada@example.com",
    name: "Ada",
    workspaces: [
      { id: "w1", name: "Demo Travel", role: "admin" },
      { id: "w2", name: "Demo Running", role: "editor" },
    ],
  };
  const routes = (more: object = {}) => ({
    "GET state": () => ({ body: state() }),
    "GET overview": { status: 500, body: { error: "not needed here" } },
    "GET me": { body: me },
    ...more,
  });
  const assign = vi.fn();
  beforeEach(() => {
    assign.mockReset();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
  });

  it("opens from the name at the bottom of the sidebar, listing each workspace with the role there", async () => {
    fakeApi(routes());
    open("");
    const user = userEvent.setup();
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    await user.click(within(sidebar()).getByRole("link", { name: /ada@example.com/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "You" })).toBeTruthy();
    expect(location.pathname).toBe("/dashboard/me");
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      "Demo Travel (working in it now)AdminLeave",
      "Demo RunningEditorLeave",
    ]);
  });

  it("leaves another workspace and stays; leaving the current one reloads in the next", async () => {
    const calls = fakeApi(
      routes({
        "POST me/workspaces/w2/leave": { body: { left: "w2" } },
        "POST me/workspaces/w1/leave": { body: { left: "w1" } },
      }),
    );
    open("me");
    const user = userEvent.setup();
    const row = (name: string) => screen.getByText(name, { selector: "td" }).closest("tr") as HTMLElement;
    await screen.findByText("Demo Running", { selector: "td" });
    await user.click(within(row("Demo Running")).getByRole("button", { name: "Leave" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Leave" }));
    expect(await screen.findByText("You left Demo Running.")).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
    await user.click(within(row("Demo Travel")).getByRole("button", { name: "Leave" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Leave" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard/"));
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual([
      "me/workspaces/w2/leave",
      "me/workspaces/w1/leave",
    ]);
  });

  it("shows why the last admin can't leave, and stays", async () => {
    fakeApi(
      routes({
        "POST me/workspaces/w1/leave": {
          status: 409,
          body: { error: "a workspace keeps one admin: make someone else admin first" },
        },
      }),
    );
    open("me");
    const user = userEvent.setup();
    await user.click(
      within((await screen.findByText("Demo Travel", { selector: "td" })).closest("tr") as HTMLElement).getByRole(
        "button",
        {
          name: "Leave",
        },
      ),
    );
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Leave" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/make someone else admin first/);
    expect(assign).not.toHaveBeenCalled();
  });

  it("saves the person's name", async () => {
    const calls = fakeApi(routes({ "POST me/name": { body: { name: "Ada L" } } }));
    open("me");
    const user = userEvent.setup();
    const field = await screen.findByLabelText("Name");
    await waitFor(() => expect(field).toHaveProperty("value", "Ada"));
    await user.clear(field);
    await user.type(field, "Ada L");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Your name is saved.")).toBeTruthy();
    expect(calls.find((c) => c.method === "POST")).toEqual({
      method: "POST",
      path: "me/name",
      body: { name: "Ada L" },
    });
  });

  it("applies the person's saved theme, and a choice changes the page at once and is saved for every device", async () => {
    let theme: string | null = "dark";
    const calls = fakeApi({
      ...routes(),
      "GET state": () => ({ body: { ...state(), user: { ...state().user, theme } } }),
      "GET me": () => ({ body: { ...me, theme } }),
      "POST me/theme": (b: unknown) => {
        const t = (b as { theme: string }).theme;
        theme = t === "system" ? null : t;
        return { body: { theme } };
      },
    });
    open("me");
    const user = userEvent.setup();
    const field = await screen.findByLabelText("Theme");
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
    expect(field).toHaveProperty("value", "dark");
    await user.selectOptions(field, "light");
    expect(document.documentElement.dataset.theme).toBe("light");
    // System: the device's setting (light here), and it's what's saved too
    await user.selectOptions(field, "system");
    expect(document.documentElement.dataset.theme).toBe(
      matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    );
    await waitFor(() => expect(field).toHaveProperty("value", "system"));
    expect(calls.filter((c) => c.method === "POST")).toEqual([
      { method: "POST", path: "me/theme", body: { theme: "light" } },
      { method: "POST", path: "me/theme", body: { theme: "system" } },
    ]);
    expect(localStorage.getItem("bongsu-theme")).toBe("system");
  });
});

describe("deleting an account (#143)", () => {
  it("is offered to someone in no workspace: their email typed, a confirm, then signed out", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const calls = fakeApi({
      "GET state": () => ({
        body: { ...state(), noWorkspace: true, workspace: null, workspaces: [], role: null },
      }),
      "POST me/delete": { body: { deleted: true } },
    });
    open("");
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "You're not in a workspace yet" });
    const button = screen.getByRole("button", { name: "Delete my account" });
    expect(button).toHaveProperty("disabled", true);
    await user.type(screen.getByLabelText("Type your email to confirm"), "ada@example.com");
    expect(button).toHaveProperty("disabled", false);
    await user.click(button);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete my account" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard/"));
    expect(calls.filter((c) => c.method === "POST")).toEqual([
      { method: "POST", path: "me/delete", body: { email: "ada@example.com" } },
    ]);
  });

  it("isn't on the person's own page while they belong to a workspace", async () => {
    fakeApi({
      "GET state": () => ({ body: state() }),
      "GET me": {
        body: {
          email: "ada@example.com",
          name: "Ada",
          theme: null,
          workspaces: [{ id: "w1", name: "Demo Travel", role: "admin" }],
        },
      },
    });
    open("me");
    await screen.findByRole("heading", { name: "Your workspaces" });
    expect(screen.queryByRole("heading", { name: "Delete your account" })).toBeNull();
  });
});

describe("Devices & passkeys: alert emails", () => {
  it("shows the person's own switch and saves a change", async () => {
    let on = true;
    const calls = fakeApi({
      "GET state": () => ({ body: state() }),
      "GET passkeys": () => ({ body: { passkeys: [], devices: [], alertMail: on } }),
      "POST alert-mail": (b: unknown) => {
        on = (b as { on: boolean }).on;
        return { body: { alertMail: on } };
      },
    });
    open("devices");
    const user = userEvent.setup();
    const box = await screen.findByRole("checkbox", { name: "Email me these alerts" });
    expect((box as HTMLInputElement).checked).toBe(true);
    await user.click(box);
    await waitFor(() => expect((box as HTMLInputElement).checked).toBe(false));
    expect(calls.find((c) => c.path === "alert-mail")).toEqual({
      method: "POST",
      path: "alert-mail",
      body: { on: false },
    });
  });
});

describe("Connections: where a missing OAuth app is added", () => {
  const routes = (s: object) => ({
    "GET state": () => ({ body: { ...state(), ...s } }),
    "GET connections": () => ({
      body: {
        connections: [],
        appsReady: [],
        kinds: [
          {
            provider: "youtube-google",
            kind: "oauth",
            label: "YouTube",
            platform: "youtube",
            app: "google",
            docs: "site/docs/youtube.md",
          },
        ],
      },
    }),
    "GET settings/oauth-apps": { body: { apps: [], encryptionKeySet: true } },
    "GET oauth-apps": { body: { apps: [], encryptionKeySet: true } },
  });

  it("sends a workspace admin to the workspace's own OAuth apps, not the admin dashboard", async () => {
    fakeApi(routes({ instanceAdmin: false }));
    open("connections");
    await userEvent.setup().click(await screen.findByRole("button", { name: "add it" }));
    await waitFor(() => expect(location.pathname).toBe("/dashboard/settings/apps"));
  });

  it("sends an instance admin to the instance's", async () => {
    fakeApi(routes({ instanceAdmin: true }));
    open("connections");
    await userEvent.setup().click(await screen.findByRole("button", { name: "add it" }));
    await waitFor(() => expect(location.pathname).toBe("/dashboard/admin/apps"));
  });
});

describe("accessibility (axe): no serious or critical violation", () => {
  const routes = {
    "GET state": () => ({ body: state() }),
    "GET overview": { status: 500, body: { error: "not needed here" } },
    "GET members": () => ({ body: { members: people, invites: [] } }),
    "GET settings": () => ({
      body: {
        name: ws.name,
        timezone: "UTC",
        digestHour: 8,
        dryRun: false,
        publicUrl: "https://bongsu.example.com",
        ntfy: { set: false, host: null },
        encryptionKeySet: true,
        iconUrl: null,
        server: { version: "0.7.0", commit: null },
      },
    }),
  };

  it("on the sign-in screen", async () => {
    fakeApi({ "GET state": () => ({ body: { ...state(), signedIn: false } }) });
    open("");
    await screen.findByRole("heading", { name: "Sign in" });
    expect(await axeProblems()).toEqual([]);
  });

  it("in the shell, on the Overview", async () => {
    fakeApi(routes);
    open("");
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(await axeProblems()).toEqual([]);
  });

  it("on Members", async () => {
    fakeApi(routes);
    open("members");
    await screen.findByText("ada@example.com", { exact: false });
    expect(await axeProblems()).toEqual([]);
  });

  it("on Settings", async () => {
    fakeApi(routes);
    open("settings");
    await screen.findByRole("heading", { name: "Version" });
    expect(await axeProblems()).toEqual([]);
  });
});

describe("Content", () => {
  const row = (key: string, extra = {}) => ({
    key,
    account: "demo_travel",
    platform: "instagram",
    label: "Reel",
    title: `Title ${key}`,
    due: "2026-12-01 09:00",
    due_at: 1796115600,
    status: "approved",
    href: `/item/${key}?w=w1`,
    ...extra,
  });
  const accounts = {
    accounts: [
      { id: "demo_travel", platform: "instagram", handle: "demo_travel", name: "Demo Travel" },
      { id: "demo_running", platform: "youtube", handle: "demo_running", name: "Demo Running" },
    ],
    platforms: [],
  };
  const routes = (list: (path: string) => unknown) => {
    const r: Record<string, () => { body: unknown }> = {
      "GET state": () => ({ body: state() }),
      "GET accounts": () => ({ body: accounts }),
    };
    return new Proxy(r, {
      get: (t, k: string) =>
        k in t ? t[k] : k.startsWith("GET content?") ? () => ({ body: list(k.slice(4)) }) : undefined,
    });
  };
  const page = (rows: unknown[], next: string | null = null) => ({ timezone: "UTC", rows, next });

  it("opens on all content, the first choice", async () => {
    const calls = fakeApi(routes(() => page([row("a"), row("b")])));
    open("content");
    await screen.findByText("Title a");
    expect(screen.getByText("Title b")).toBeTruthy();
    expect(calls.filter((c) => c.path.startsWith("content")).map((c) => c.path)).toEqual(["content?show=all"]);
    const show = screen.getByLabelText("Show") as HTMLSelectElement;
    expect([show.value, show.options[0].text]).toEqual(["all", "All content"]);
  });

  it("filters change the request and the address", async () => {
    const calls = fakeApi(routes(() => page([row("a")])));
    open("content");
    await screen.findByText("Title a");
    await userEvent.selectOptions(screen.getByLabelText("Show"), "Missed");
    await waitFor(() => expect(calls.some((c) => c.path === "content?show=missed")).toBe(true));
    expect(location.search).toContain("show=missed");
    cleanup();
    const again = fakeApi(routes(() => page([row("a")])));
    open("content?show=posted&account=demo_travel");
    await screen.findByText("Title a");
    expect(again.some((c) => c.path === "content?show=posted&account=demo_travel")).toBe(true);
  });

  it("each row opens the item in the creator app", async () => {
    fakeApi(routes(() => page([row("a")])));
    open("content");
    const link = await screen.findByRole("link", { name: "Title a" });
    expect(link.getAttribute("href")).toBe("/item/a?w=w1");
  });

  it("show more loads the next page", async () => {
    const calls = fakeApi(routes((path) => (path.includes("cursor=c1") ? page([row("b")]) : page([row("a")], "c1"))));
    open("content");
    await screen.findByText("Title a");
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    await screen.findByText("Title b");
    expect(screen.getByText("Title a")).toBeTruthy();
    expect(calls.some((c) => c.path === "content?show=all&cursor=c1")).toBe(true);
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("an empty filter says so", async () => {
    fakeApi(routes(() => page([])));
    open("content");
    await screen.findByText(/^Nothing planned or posted yet/);
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Creator view" }).getAttribute("href")).toBe(
      "/?w=w1",
    );
  });

  it("each filter's empty list says so in its own words", async () => {
    fakeApi(routes(() => page([])));
    open("content");
    await screen.findByText(/^Nothing planned or posted yet\./);
    await userEvent.selectOptions(screen.getByLabelText("Show"), "drafts");
    await screen.findByText(/^No drafts\./);
    await userEvent.selectOptions(screen.getByLabelText("Show"), "approval");
    await screen.findByText(/^Nothing needs approval\./);
  });

  it("names the accounts, not their ids", async () => {
    fakeApi(routes(() => page([row("a")])));
    open("content");
    await screen.findByText("Title a");
    const opt = within(screen.getByLabelText("Account")).getByRole("option", { name: "Demo Running" });
    expect((opt as HTMLOptionElement).value).toBe("demo_running");
  });

  it("shows a failed show more, and retries it", async () => {
    let fail = true;
    const calls = fakeApi({
      "GET state": () => ({ body: state() }),
      "GET accounts": () => ({ body: accounts }),
      "GET content?show=all": () => ({ body: page([row("a")], "c1") }),
      "GET content?show=all&cursor=c1": () =>
        fail ? { status: 500, body: { error: "Boom" } } : { body: page([row("b")]) },
    });
    open("content");
    await screen.findByText("Title a");
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Boom");
    expect(screen.getByText("Title a")).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Title b");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(calls.filter((c) => c.path.endsWith("cursor=c1")).length).toBe(2);
  });

  it("drops a slow answer to an earlier filter", async () => {
    let release: () => void = () => {};
    const slow = new Promise<void>((r) => {
      release = r;
    });
    fakeApi({
      "GET state": () => ({ body: state() }),
      "GET accounts": () => ({ body: accounts }),
      "GET content?show=all": async () => {
        await slow;
        return { body: page([row("old")]) };
      },
      "GET content?show=missed": () => ({ body: page([row("new")]) }),
    });
    open("content");
    await userEvent.selectOptions(await screen.findByLabelText("Show"), "Missed");
    await screen.findByText("Title new");
    release();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Title old")).toBeNull();
    expect(screen.getByText("Title new")).toBeTruthy();
  });

  it("has no accessibility problems", async () => {
    fakeApi(routes(() => page([row("a", { status: "failed" })])));
    open("content");
    await screen.findByText("Title a");
    expect(await axeProblems()).toEqual([]);
  });
});

describe("Sign in", () => {
  it("links the instance's privacy policy and terms", async () => {
    fakeApi({ "GET state": () => ({ body: { ...state(), signedIn: false } }) });
    open("");
    await screen.findByRole("heading", { name: "Sign in" });
    expect(screen.getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe("/privacy/");
    expect(screen.getByRole("link", { name: "Terms" }).getAttribute("href")).toBe("/terms/");
  });
});

describe("Keys & tokens: the new secret opens in a popup", () => {
  it.each([
    ["Create a token", "Create the token", "CLI token for laptop", "demo-token"],
    ["Create a key", "Create the key", "Key for laptop", "demo-key"],
  ])("%s: shows it in a dialog that asks before closing uncopied", async (start, submit, title, secret) => {
    fakeApi({
      "GET state": () => ({ body: state() }),
      "GET keys": { body: { scopes: ["read"], keys: [] } },
      "GET tokens": { body: { rights: [], days: [90], tokens: [] } },
      "POST tokens": { body: { token: "demo-token", name: "laptop" } },
      "POST keys": { body: { key: "demo-key", name: "laptop" } },
    });
    const ask = vi.fn(() => false);
    vi.stubGlobal("confirm", ask);
    open("keys");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: start }));
    await user.type(await screen.findByLabelText("Name"), "laptop");
    await user.click(screen.getByRole("button", { name: submit }));
    const dialog = await screen.findByRole("dialog", { name: title });
    expect(within(dialog).getByText(secret)).toBeTruthy();
    // neither Done nor Escape loses it before it's copied
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    await user.keyboard("{Escape}");
    expect(ask).toHaveBeenCalledTimes(2);
    expect(screen.getByText(secret)).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Copy" }));
    expect(await navigator.clipboard.readText()).toBe(secret);
    await user.click(await within(dialog).findByRole("button", { name: "Done" }));
    expect(ask).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByText(secret)).toBeNull());
  });
});
