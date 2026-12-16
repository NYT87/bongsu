// The dashboard (DESIGN.md): signed out, the bootstrap or sign-in card; signed in, a sidebar of sections and the
// page. Paths live under /dashboard/ (the Worker serves index.html for each).

import { applyTheme } from "@bongsu/web/theme";
import { takeWorkspaceParam } from "@bongsu/web/workspace-link";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { type FormEvent, type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import { APP_ONLY, ApiError, api, manages, NAVIGATED, STATE_STALE, switchWorkspace } from "./api";
import { Guide, GuideLink } from "./docs";
import { Accounts } from "./pages/Accounts";
import { AdminAudit, Audit } from "./pages/Audit";
import { Connections } from "./pages/Connections";
import { Content } from "./pages/Content";
import { Devices } from "./pages/Devices";
import { AcceptInvite, FirstWorkspace } from "./pages/FirstRun";
import { GetStarted } from "./pages/GetStarted";
import { Keys } from "./pages/Keys";
import { Me } from "./pages/Me";
import { Media } from "./pages/Media";
import { Members } from "./pages/Members";
import { OAuthApps } from "./pages/OAuthApps";
import { Overview } from "./pages/Overview";
import { Settings } from "./pages/Settings";
import { Videos } from "./pages/Videos";
import { Workspaces } from "./pages/Workspaces";
import { Switcher } from "./Switcher";
import { Brand, Card, Field, Loading, SecretOnce, Toasts } from "./ui";

export interface State {
  bootstrapNeeded: boolean;
  setupTokenSet: boolean;
  signedIn: boolean;
  user: { id: string; email: string | null; name: string | null; theme?: string | null } | null;
  /** Instance admins also get the admin dashboard (Workspaces, Media, OAuth apps). */
  instanceAdmin: boolean;
  /** The role in the workspace: admin, editor or creator (who uses the app instead). */
  role: string | null;
  /** Signed in, in no workspace: the first run's "create one" (an instance admin), or waiting for an invite. */
  noWorkspace: boolean;
  /** Whether the instance has a workspace at all (archived ones too): an instance admin in none of them gets the
   *  Instance pages, not the first run's "create your first workspace". */
  anyWorkspace: boolean;
  /** The session's workspace, if any. */
  workspace: { id: string; name: string; iconUrl: string | null } | null;
  /** The workspaces this person can open (creator-only ones left out): more than one gets the switcher. */
  workspaces: { id: string; name: string; role: string; iconUrl: string | null }[];
  dryRun: boolean;
  publicUrl: string;
}

const SECTIONS = [
  ["", "Overview", Overview],
  ["content", "Content", Content],
  ["connections", "Connections", Connections],
  ["accounts", "Accounts", Accounts],
  ["videos", "Videos", Videos],
  ["devices", "Devices & passkeys", Devices],
  ["keys", "Keys & tokens", Keys],
  ["members", "Members", Members],
  ["audit", "Audit", Audit],
  ["settings", "Settings", Settings],
] as const;
/** What's instance-wide: the admin dashboard's pages (/dashboard/admin/…), an instance admin's only. */
const INSTANCE = [
  ["admin/workspaces", "Workspaces", Workspaces],
  ["admin/media", "Media", Media],
  ["admin/apps", "OAuth apps", OAuthApps],
  ["admin/audit", "Audit", AdminAudit],
] as const;
/** Where the admin pages were before the admin dashboard, still in links already sent (emails, bookmarks). */
const MOVED: readonly string[] = ["workspaces", "media", "apps"];
/** What an editor doesn't see (the server refuses them too): the workspace's connections, members and settings. */
const ADMINS_ONLY: readonly string[] = ["connections", "members", "settings"];
/** What an instance admin in no workspace has besides the admin pages: their own passkeys and devices. */
const OUTSIDE: readonly string[] = ["devices"];
/** Pages that belong to no workspace: switching workspaces stays on them. */
const NO_WORKSPACE: readonly string[] = ["devices"];
/** Pages reached from other pages, not the sidebar. */
const HIDDEN = [["start", "Get started", GetStarted]] as const;
/** The person's own page, from their name at the bottom of the sidebar, in either dashboard. */
const ME = ["me", "You", Me] as const;

/** After a section change, the new page's heading takes focus, so the keyboard and screen readers start there (not on
 *  the sidebar link). The first load leaves focus alone. */
const focusHeading = () => requestAnimationFrame(() => document.querySelector<HTMLElement>("#main h1")?.focus());

/** The page: the path's first part, or `admin/<page>` in the admin dashboard. An old admin path moves to its new one. */
const sectionOf = () => {
  const [first = "", second = ""] = location.pathname.replace(/^\/dashboard\/?/, "").split("/");
  if (first === "admin") return `admin/${second}`;
  if (!MOVED.includes(first)) return first;
  history.replaceState(null, "", `/dashboard/admin/${first}${location.search}`);
  return `admin/${first}`;
};

/** Load the state, first moving the session to `w` when that's another workspace (a link from the app); a 403 there
 *  answers `refused`, with the session where it was. */
async function loadState(w: string | null): Promise<{ state: State; refused: boolean }> {
  const state = await api<State>("state");
  if (!w || !state.signedIn || state.workspace?.id === w) return { state, refused: false };
  try {
    await switchWorkspace(w);
  } catch (e) {
    if (e instanceof ApiError && e.status === 403) return { state, refused: true };
    throw e;
  }
  return { state: await api<State>("state"), refused: false };
}

export function App() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState(sectionOf);
  // The workspace a link from the app names (?w=), taken off the address. It waits here until it's used: signed out,
  // the person signs in first and then lands in that workspace.
  const pending = useRef<string | null>(null);
  const [linkRefused, setLinkRefused] = useState(false);
  if (pending.current === null && location.search) {
    const { w, cleaned } = takeWorkspaceParam(location);
    if (w) {
      pending.current = w;
      history.replaceState(history.state, "", cleaned);
    }
  }
  // the first page once in a workspace: Get started; a workspace made for someone else waits on Workspaces
  const toStart = (where: "start" | "admin/workspaces" = "start") => {
    history.replaceState(null, "", `/dashboard/${where}`);
    setSection(where);
  };
  // a 403 with `app: true` (api.ts): this person is a creator, who works in the app
  const [appOnly, setAppOnly] = useState(false);
  useEffect(() => {
    const f = () => setAppOnly(true);
    addEventListener(APP_ONLY, f);
    return () => removeEventListener(APP_ONLY, f);
  }, []);
  const load = useCallback(() => {
    loadState(pending.current)
      .then(({ state: s, refused }) => {
        if (s.signedIn) pending.current = null;
        setLinkRefused(refused);
        setState(s);
        setError(null);
        // the person's own theme, the same on every device (signed out: this device's stays)
        if (s.user) applyTheme(s.user.theme);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  // the admin dashboard is an instance admin's: anyone else who opens one of its paths goes back to their workspace
  // (the server refuses its requests too)
  const refused = !!state && section.startsWith("admin/") && !state.instanceAdmin;
  useEffect(() => {
    if (!refused) return;
    history.replaceState(null, "", "/dashboard/");
    setSection("");
  }, [refused]);
  useEffect(() => {
    addEventListener(STATE_STALE, load);
    return () => removeEventListener(STATE_STALE, load);
  }, [load]);
  useEffect(() => {
    const f = () => {
      setSection(sectionOf());
      focusHeading();
    };
    addEventListener("popstate", f);
    return () => removeEventListener("popstate", f);
  }, []);
  const go = (s: string) => {
    history.pushState(null, "", `/dashboard/${s}`);
    setSection(s);
    dispatchEvent(new Event(NAVIGATED));
    scrollTo(0, 0);
    focusHeading();
  };

  // The guides read the same signed in or not (the first visit's setup token points at one).
  if (section === "docs") return <Guide name={location.pathname.split("/")[3] || "README"} />;
  // An invite link, signed in or not: joining signs in as the person invited, in the workspace they join.
  if (section === "invite")
    return (
      <AcceptInvite
        token={location.pathname.split("/")[3] ?? ""}
        onDone={() => {
          history.replaceState(null, "", "/dashboard/");
          setSection("");
          load();
        }}
      />
    );
  if (!state)
    return (
      <main className="centered">
        <Brand />
        <Loading error={error} retry={load} />
      </main>
    );
  if (state.bootstrapNeeded)
    return (
      <Bootstrap
        state={state}
        onDone={() => {
          // the instance admin creates the first workspace (state.noWorkspace), then lands on Get started
          toStart();
          load();
        }}
      />
    );
  if (!state.signedIn) return <SignIn onDone={load} />;
  // an instance admin in no workspace, on an instance that has some: the admin dashboard (Shell), to open or restore one
  if (state.noWorkspace && !(state.instanceAdmin && state.anyWorkspace))
    return (
      <FirstWorkspace
        state={state}
        onDone={(invited) => {
          toStart(invited ? "admin/workspaces" : "start");
          load();
        }}
        onSignOut={load}
      />
    );
  if (appOnly || (state.role === "creator" && !state.instanceAdmin))
    return (
      <AppOnly
        onSignOut={() => {
          setAppOnly(false);
          load();
        }}
      />
    );
  return (
    <Toasts>
      <Shell state={state} section={section} go={go} onSignOut={load} linkRefused={linkRefused} />
    </Toasts>
  );
}

function Shell({
  state,
  section,
  go,
  onSignOut,
  linkRefused,
}: {
  state: State;
  section: string;
  go: (s: string) => void;
  onSignOut: () => void;
  /** A link from the app named a workspace this person can't open here. */
  linkRefused: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Escape closes the drawer (narrow screens), like the menu button
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [open]);
  const [switchError, setSwitchError] = useState<string | null>(
    linkRefused ? "You can't open that workspace here, so this is the one you were last in." : null,
  );
  // an instance admin in no workspace: nothing of a workspace's, so the admin dashboard is where they are
  const outside = state.noWorkspace;
  // the admin dashboard (App sends anyone else back), or the workspace's pages
  const admin = state.instanceAdmin && (outside || section.startsWith("admin/"));
  const sections = admin
    ? [...INSTANCE, ...(outside ? SECTIONS.filter(([s]) => OUTSIDE.includes(s)) : [])]
    : manages(state)
      ? SECTIONS
      : SECTIONS.filter(([s]) => !ADMINS_ONLY.includes(s));
  const hidden = [...(manages(state) && !admin ? HIDDEN : []), ME];
  const current = [...sections, ...hidden].find(([s]) => s === section) ?? sections[0];
  const nav = (s: string) => (e: MouseEvent) => {
    e.preventDefault();
    setOpen(false);
    go(s);
  };
  const link = ([s, label]: (typeof sections)[number]) => (
    <a
      key={s}
      className="ds-nav__link"
      href={`/dashboard/${s}`}
      aria-current={s === current[0] ? "page" : undefined}
      onClick={nav(s)}
    >
      {label}
    </a>
  );
  const Body = current[2];
  const switchTo = async (id: string) => {
    setSwitchError(null);
    try {
      await switchWorkspace(id);
      // a full reload loads the state again in the new workspace; the pages of one workspace's start over at Overview
      location.assign(`/dashboard/${NO_WORKSPACE.includes(section) ? section : ""}`);
    } catch (e) {
      setSwitchError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="ds-app">
      <a className="ds-skip" href="#main">
        Skip to content
      </a>
      {/* under 860px: a top bar with the menu button; the sidebar opens over the page as a drawer */}
      <header className="ds-app__bar dash-bar">
        <button
          type="button"
          className="ds-app__toggle ds-btn ds-btn--ghost ds-btn--icon-only ds-btn--md"
          aria-label="Menu"
          aria-expanded={open}
          aria-controls="sidebar"
          onClick={() => setOpen(!open)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <span className="dash-bar__title">{admin || !state.workspace ? "Bongsu" : state.workspace.name}</span>
      </header>
      <aside id="sidebar" className="ds-app__sidebar" data-open={open ? "" : undefined}>
        {/* the admin dashboard is the instance's (the brand); the workspace's pages show the workspace's token */}
        {admin || !state.workspace ? (
          <>
            <Brand />
            {admin && (
              <div className="workspace">
                <div className="workspace-name">Instance admin</div>
              </div>
            )}
          </>
        ) : (
          <Switcher state={state} onSwitch={switchTo} />
        )}
        <nav className="ds-nav" aria-label="Sections">
          {sections.map(link)}
        </nav>
        {/* the way between the two dashboards: an instance admin's into the admin one, and back to the workspace */}
        {state.instanceAdmin && (admin ? state.workspace : true) && (
          <nav className="ds-nav dash-switch" aria-label="Dashboards">
            {admin ? (
              <a className="ds-nav__link" href="/dashboard/" onClick={nav("")}>
                Back to {state.workspace?.name}
              </a>
            ) : (
              <a className="ds-nav__link" href="/dashboard/admin/workspaces" onClick={nav("admin/workspaces")}>
                Admin dashboard
              </a>
            )}
          </nav>
        )}
        {/* a plain link to the same workspace in the app; the address is core/notify.ts withWorkspace's shape */}
        {state.workspace && (
          <nav className="ds-nav dash-switch" aria-label="Creator app">
            <a className="ds-nav__link" href={`/?w=${encodeURIComponent(state.workspace.id)}`}>
              Creator view
            </a>
          </nav>
        )}
        {/* Who is signed in, and the way out: an icon button with its name for screen readers and as a tooltip. */}
        <div className="user">
          <a
            className="who"
            href="/dashboard/me"
            aria-current={current[0] === "me" ? "page" : undefined}
            onClick={nav("me")}
          >
            <div className="name">{state.user?.name ?? state.user?.email}</div>
            <div className="muted">{state.user?.email}</div>
          </a>
          <button
            type="button"
            className="ds-btn ds-btn--ghost ds-btn--icon-only ds-btn--md"
            aria-label="Sign out"
            title="Sign out"
            onClick={async () => {
              await api("signout", {});
              onSignOut();
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </button>
        </div>
      </aside>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a pointer's way out of the drawer; Escape and the menu button are the keyboard's */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above */}
      <div className="ds-app__scrim" onClick={() => setOpen(false)} />
      <main className="ds-app__main" id="main" tabIndex={-1}>
        <div className="content">
          {switchError && (
            <div className="ds-alert ds-alert--danger banner" role="alert">
              {switchError}
            </div>
          )}
          {state.dryRun && (
            <div className="ds-alert ds-alert--warn banner" role="status">
              <span>
                <strong>Dry run:</strong> nothing is published.{" "}
                <span className="banner-more">
                  Every step runs and notifies instead (set <code>DRY_RUN = "0"</code> in the wrangler files to go
                  live).
                </span>{" "}
                {!admin && (
                  <a
                    className="banner-short"
                    href="/dashboard/settings"
                    onClick={(e) => {
                      e.preventDefault();
                      go("settings");
                    }}
                  >
                    How to go live
                  </a>
                )}
              </span>
            </div>
          )}
          <Body state={state} go={go} />
        </div>
      </main>
    </div>
  );
}

/** A creator signed in: the dashboard isn't theirs, the app is. */
function AppOnly({ onSignOut }: { onSignOut: () => void }) {
  useEffect(() => {
    document.title = "Bongsu dashboard";
  }, []);
  return (
    <main className="centered">
      <Brand />
      <Card>
        <h1>Creators use the Bongsu app</h1>
        <p className="muted">Your posts, approvals and accounts are in the app.</p>
        <div className="actions stacked">
          <a className="ds-btn ds-btn--primary ds-btn--md" href="/">
            Open the app
          </a>
          <button
            type="button"
            className="ds-btn ds-btn--link ds-btn--sm"
            onClick={async () => {
              await api("signout", {});
              onSignOut();
            }}
          >
            Sign out
          </button>
        </div>
      </Card>
    </main>
  );
}

/** The first visit: the setup token, a name and email, a passkey, then the recovery codes. */
function Bootstrap({ state, onDone }: { state: State; onDone: () => void }) {
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  useEffect(() => {
    document.title = "Set up · Bongsu dashboard";
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const o = await api<{ options: never; challengeId: string }>("bootstrap/options", { token, email, name });
      const response = await startRegistration({ optionsJSON: o.options });
      const r = await api<{ recoveryCodes: string[] }>("bootstrap/verify", {
        challengeId: o.challengeId,
        response,
        device: navigator.userAgent.includes("Mac") ? "Mac" : "this computer",
      });
      setCodes(r.recoveryCodes);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (codes)
    return (
      <main className="centered">
        <Brand />
        <Card>
          <h1>You're in</h1>
          <p className="muted">
            If you ever lose every passkey, one of these codes signs you in (each works once). Keep them somewhere safe,
            away from this computer.
          </p>
          <SecretOnce title="Recovery codes" lines={codes} onDone={onDone} />
        </Card>
      </main>
    );
  return (
    <main className="centered">
      <Brand />
      <Card>
        <h1>Set up Bongsu</h1>
        <p className="muted">
          You're the first one here: you'll run this instance and create its workspaces. Your passkey (this device's
          fingerprint, face or PIN) signs you in from now on; no password.
        </p>
        {!state.setupTokenSet && (
          <p className="error" role="alert">
            SETUP_TOKEN isn't set on the Worker yet: see <GuideLink doc="deploy-cloudflare">the deploy guide</GuideLink>
            .
          </p>
        )}
        <form onSubmit={submit}>
          <Field label="Setup token" help="The SETUP_TOKEN secret you set when deploying.">
            {(p) => (
              <input
                {...p}
                className="ds-control mono"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                autoComplete="off"
                required
              />
            )}
          </Field>
          <Field label="Your name">
            {(p) => (
              <input
                className="ds-control"
                {...p}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
              />
            )}
          </Field>
          <Field label="Email" help="It's how you sign in: nothing is sent to it.">
            {(p) => (
              <input
                className="ds-control"
                {...p}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                required
              />
            )}
          </Field>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="actions stacked">
            <button className="ds-btn ds-btn--primary ds-btn--md" type="submit" aria-disabled={busy}>
              {busy ? "Waiting for the passkey…" : "Create my passkey"}
            </button>
          </div>
        </form>
      </Card>
    </main>
  );
}

/** Email, then the passkey; a recovery code when every passkey is lost. */
function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    document.title = "Sign in · Bongsu dashboard";
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (recovery) await api("signin/recovery", { email, code });
      else {
        const o = await api<{ options: never; challengeId: string }>("signin/options", { email });
        const response = await startAuthentication({ optionsJSON: o.options });
        await api("signin/verify", { challengeId: o.challengeId, response });
      }
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="centered">
      <Brand />
      <Card>
        <h1>Sign in</h1>
        <p className="muted">The Bongsu dashboard: connections, accounts, devices and keys.</p>
        <form onSubmit={submit}>
          <Field label="Email">
            {(p) => (
              <input
                className="ds-control"
                {...p}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username webauthn"
                required
              />
            )}
          </Field>
          {recovery && (
            <Field label="Recovery code" help="One of the codes you saved when you signed up.">
              {(p) => (
                <input
                  {...p}
                  className="ds-control mono"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  autoComplete="one-time-code"
                  required
                />
              )}
            </Field>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="actions stacked">
            <button className="ds-btn ds-btn--primary ds-btn--md" type="submit" aria-disabled={busy}>
              {recovery ? "Sign in with the code" : busy ? "Waiting for the passkey…" : "Continue with passkey"}
            </button>
            <button type="button" className="ds-btn ds-btn--link ds-btn--sm" onClick={() => setRecovery(!recovery)}>
              {recovery ? "Use my passkey" : "Lost your passkeys?"}
            </button>
          </div>
        </form>
      </Card>
      <p className="muted small">
        <a href="/privacy/">Privacy</a> · <a href="/terms/">Terms</a>
      </p>
    </main>
  );
}
