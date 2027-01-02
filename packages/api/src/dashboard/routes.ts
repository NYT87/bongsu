// The dashboard's API, /admin-api (docs/PLAN.md 2.8, Phase 4b): setting up and managing an instance. People sign in
// with an email and a passkey (their own passkeys only); the first one bootstraps the instance with SETUP_TOKEN.
// Its sessions are separate from the PWA's (their own cookie, 12 hours), and changes to who can do what (agent keys,
// devices, passkeys, revoking) need a passkey check from the last 10 minutes. Agent keys and PWA sessions can't reach
// anything here.
import {
  type Account,
  captionRules,
  listAccounts,
  setAccountSettings,
  trialDefaultOn,
  trialEligible,
  youtubeAccounts,
} from "@bongsu/core/accounts";
import { auditDetail, noEmail } from "@bongsu/core/audit-safe";
import { ReleaseError } from "@bongsu/core/clients/youtube";
import {
  type ConnectBack,
  ConnectError,
  callbackPath,
  connectCallbackPath,
  connectionAccounts,
  driveRedirectUri,
  finishConnect,
  oauthApps,
  pasteConnect,
  readyAppIds,
  removeConnection,
  removeOAuthApp,
  removeWorkspaceOAuthApp,
  saveOAuthApp,
  saveWorkspaceOAuthApp,
  startConnect,
  workspaceOAuthApps,
} from "@bongsu/core/connections";
import { CONTENT_SHOWS, ContentCursorError, type ContentShow, contentList } from "@bongsu/core/content-list";
import { type Cron, CronError, firings, matcher, nextFiring, parseCron } from "@bongsu/core/cron";
import { CryptoError } from "@bongsu/core/crypto";
import { dueFrom, WhenError, waitingApproval } from "@bongsu/core/data";
import type { Env } from "@bongsu/core/env";
import { FOLLOW_UP_METRICS, followUpRule } from "@bongsu/core/follow-ups";
import { sha256Hex } from "@bongsu/core/formats/approved";
import type { LintRules } from "@bongsu/core/formats/caption-lint";
import { isTimeZone, utcIso, zoneStamp } from "@bongsu/core/formats/time";
import { ICON_MAX_BYTES, IconError, iconHashes, iconUrl, removeIcon, setIcon, withIconUrls } from "@bongsu/core/icon";
import { createInvite, keptInviteUrl, MemberError, removeMember, setRole } from "@bongsu/core/invites";
import { FolderError } from "@bongsu/core/media/folders";
import { offeredKinds, STORE_KINDS, type StoreKind, storeRows } from "@bongsu/core/media/index";
import {
  finishDriveConnect,
  makeWorkspaceFolders,
  removeStore,
  renameWorkspaceFolder,
  rootInput,
  StoreError,
  s3Credentials,
  s3Settings,
  saveDriveRoot,
  savedCredentials,
  savedSettings,
  saveStore,
  setDefaultStore,
  startDriveConnect,
  testStore,
  useInstanceDefault,
  waitingApprovalsIn,
} from "@bongsu/core/media/manage";
import { withWorkspace } from "@bongsu/core/notify";
import { NtfyError, postNtfy, setWorkspaceNtfy, workspaceNtfy } from "@bongsu/core/ntfy";
import {
  AccountError,
  addMember,
  archiveWorkspace,
  createUser,
  createWorkspace,
  DELETED_USER,
  deleteAccount,
  InstanceAdminError,
  NAME_MAX,
  newUserId,
  renameWorkspace,
  restoreWorkspace,
  setInstanceAdmin,
  workspaceName,
} from "@bongsu/core/people";
import { platform, platforms } from "@bongsu/core/platforms/index";
import {
  describePlatform,
  type Format,
  formatLabel,
  NO_LINT,
  OptionsError,
  validateOptions,
} from "@bongsu/core/platforms/types";
import { connectSpecs, providerRegistration } from "@bongsu/core/providers/index";
import { moveRelease, releaseStatus } from "@bongsu/core/release";
import { isInstanceAdmin, isRole } from "@bongsu/core/roles";
import { type RunName, type Schedule, schedulesOff, upkeepDue, upkeepSharesWith } from "@bongsu/core/schedules";
import { channelUploads, extendUploads, missingNote, uploadsState } from "@bongsu/core/uploads";
import {
  callerZone,
  checkName,
  memberName,
  memberNames,
  NameError,
  sessionWorkspace,
  setDisplayName,
  setUserName,
  setUserTheme,
  setWorkspaceSettings,
  type Theme,
  themeOf,
  workspaceRef,
  workspaceSettings,
  workspacesOf,
} from "@bongsu/core/workspaces";
import { type Context, Hono } from "hono";
import { scopesOf, withinAttempts } from "../agent/auth";
import { FILTER, listDrafts } from "../agent/ops";
import { AcceptError, DASHBOARD_ROLES, inviteOptions, invitePreview, inviteVerify } from "../pwa/invite";
import {
  createSession,
  endOtherSessions,
  endSession,
  leaveWorkspace,
  markVerified,
  oauthCookie,
  openWorkspace,
  randomToken,
  readCookie,
  readOauthCookie,
  type Session,
  sessionCookie,
  setSessionWorkspace,
  validSession,
} from "../pwa/session";
import {
  authenticationOptions,
  realVerifiers,
  registrationOptions,
  type Verifiers,
  verifyAuthentication,
  verifyRegistration,
} from "../pwa/webauthn";
import { serverVersion } from "../version";

type Vars = {
  Bindings: Env;
  Variables: { session: Session; token: string; workspace: string; role: string; instanceAdmin: boolean; area: Area };
};
type C = Context<Vars>;
// The three guards (the roles table: docs/superpowers/specs/2026-11-04-phase13-people-roles-design.md, section 1).
// Each page is tagged by the router itself (app.use on its route pattern, below), never by reading the URL again:
// Hono matches the decoded path, so a second look at the raw one would miss `/admin-api/%77orkspaces`.
type Area = {
  /** Instance-wide (workspaces, media stores, OAuth apps, who the instance admins are): instance admins only, reading
   *  included, since the instance's settings aren't a workspace's. */
  instance?: true;
  /** What an instance admin in no workspace reaches besides the instance's pages: the passkey check the instance's
   *  changes ask for, their own passkeys and devices, and the instance's audit (`?instance=1`). None of it reads a
   *  workspace's data. */
  noWorkspace?: true;
  /** The person's own, for anyone signed in, in no workspace too (their page, and the passkey check deleting their
   *  account asks for: #143). */
  own?: true;
  /** Changes to a workspace's members, invites, agent keys, accounts, connections and settings: its admins' (and the
   *  instance admins'). The person's own passkeys, devices and CLI tokens are every member's. Moving a release date
   *  (videos) is editing the plan: an editor's too. */
  managing?: true;
  /** What an editor doesn't even read: the workspace's members, invites, agent keys, connections and settings. The
   *  overview, accounts and videos are theirs to read, and their own passkeys, devices and CLI tokens to manage. */
  notEditors?: true;
};
/** Each page under /admin-api/<name> (the name and everything below it) and its area; a page not listed is any
 *  member's. */
const AREAS: Record<string, Area> = {
  workspaces: { instance: true },
  "media-stores": { instance: true },
  "oauth-apps": { instance: true },
  scheduler: { instance: true },
  "instance-admins": { instance: true },
  users: { instance: true },
  verify: { own: true },
  passkeys: { noWorkspace: true },
  devices: { noWorkspace: true },
  "recovery-codes": { noWorkspace: true },
  // the person's own page: their name, their workspaces, and deleting their account once they're in none (#143)
  me: { own: true },
  // the person's own alert emails: an instance admin in no workspace still gets the instance's
  "alert-mail": { noWorkspace: true },
  audit: { noWorkspace: true },
  // switching workspaces: someone whose session works nowhere (an instance admin in none) picks one here
  session: { noWorkspace: true },
  members: { managing: true, notEditors: true },
  invites: { managing: true, notEditors: true },
  keys: { managing: true, notEditors: true },
  connections: { managing: true, notEditors: true },
  settings: { managing: true, notEditors: true },
  accounts: { managing: true },
  connect: { managing: true },
};

/** A draft's kind as the format it becomes (a Shorts comment has none: the platform's word for a post). */
const DRAFT_FORMAT: Record<string, Format> = { reel: "video", photo: "image", carousel: "carousel" };

/** How recent the last passkey check must be for changes to who can do what. */
export const FRESH_S = 10 * 60;
const DEVICE_CODE_S = 15 * 60;
/** Recovery-code sign-ins an email gets in RECOVERY_MIN minutes, right or wrong. */
const RECOVERY_TRIES = 5;
const RECOVERY_MIN = 15;
const SCOPES = ["read", "draft", "plan", "pause", "reschedule", "metrics"] as const;
/** How long a CLI token may last, in days. */
const TOKEN_DAYS = [30, 90, 365] as const;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

class AdminError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 429,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** A person's name from a request (empty: none), or a 400. */
const personName = (v: unknown) => {
  try {
    return checkName(v ?? "");
  } catch (e) {
    if (e instanceof NameError) throw new AdminError(400, e.message);
    throw e;
  }
};

/** "ABCD-EFGH": unambiguous letters and digits (no 0/O, 1/I). */
const code = (n: number) => {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 letters: the low 5 bits of a random byte pick one without bias
  const b = crypto.getRandomValues(new Uint8Array(n));
  const s = [...b].map((x) => A[x & 31]).join("");
  return s.replace(/(.{4})(?=.)/g, "$1-");
};

const RUN_NAMES: readonly RunName[] = ["instagram", "shorts", "upkeep"];
/** A run's `run_last:<name>` row (core/budget.ts `recordRun`). */
interface RunLast {
  at: number;
  used: number;
  limit: number | "unlimited";
  stopped: string[];
  invalid: string | null;
  /** Its limit was a part of RUN_SUBREQUESTS, split with the runs sharing its minute (absent in rows from before). */
  shared?: boolean;
}
const WEEK_MINUTES = 7 * 24 * 60;

const overlap = (a: Set<number>, b: Set<number>) => [...a].some((v) => b.has(v));

/** Whether two schedules fire on the same minute within the week after `now`. Most pairs (the defaults) differ in
 *  their minutes, so the week is walked only when they could meet, and then only `a`'s firings, from the sets: this
 *  Worker's CPU is short too. */
function sharesAMinute(a: Cron, b: Cron, now: Date): boolean {
  if (!overlap(a.minutes, b.minutes) || !overlap(a.hours, b.hours)) return false;
  const start = Math.floor(now.getTime() / 60_000) * 60_000;
  const fires = matcher(b);
  for (const t of firings(a, start, start + WEEK_MINUTES * 60_000)) if (fires(t)) return true;
  return false;
}

/** The recorded schedules with each one's next firing and the runs it shares a minute with in the next week: those
 *  start in one invocation, which on Workers free shares its CPU and its calls. An invalid one has neither. */
function schedulerRuns(recorded: Schedule[], now: Date) {
  const crons = recorded.map((s) => {
    if (s.error) return null;
    try {
      return parseCron(s.expr);
    } catch {
      return null;
    }
  });
  const shared = recorded.map(() => new Set<RunName>());
  const isTick = (i: number) => recorded[i].name !== "upkeep";
  // ticks with ticks: any common minute
  for (const [i, a] of crons.entries())
    for (const [j, b] of crons.entries())
      if (i < j && a && b && isTick(i) && isTick(j) && sharesAMinute(a, b, now)) {
        shared[i].add(recorded[j].name);
        shared[j].add(recorded[i].name);
      }
  // upkeep with the ticks: only the minutes it can't move away from
  const u = recorded.findIndex((s) => s.name === "upkeep");
  const upkeep = u >= 0 ? crons[u] : null;
  const ticks = crons.flatMap((cron, i) => (cron && isTick(i) ? [{ name: recorded[i].name, cron }] : []));
  const tickCrons = ticks.map((t) => t.cron);
  if (upkeep) {
    for (const name of upkeepSharesWith(upkeep, ticks, now)) {
      shared[u].add(name);
      shared[recorded.findIndex((s) => s.name === name)].add("upkeep");
    }
  }
  return recorded.map((s, i) => {
    const cron = crons[i];
    let next: string | null = null;
    try {
      if (cron) {
        let t = nextFiring(cron, now);
        // upkeep makes way for a tick in its minute: it then runs the minute after (core's upkeepDue)
        if (i === u && !upkeepDue(cron, tickCrons, t)) t = new Date(t.getTime() + 60_000);
        next = utcIso(t.getTime() / 1000);
      }
    } catch (e) {
      if (!(e instanceof CronError)) throw e;
    }
    return {
      name: s.name,
      expr: s.expr,
      variable: s.variable,
      source: s.source,
      error: s.error,
      next,
      shared: RUN_NAMES.filter((n) => shared[i].has(n)),
    };
  });
}

export function adminRoutes(fetcher: typeof fetch, verifiers: Verifiers = realVerifiers) {
  const app = new Hono<Vars>();
  const nowS = () => Math.floor(Date.now() / 1000);
  const origin = (c: C) => c.env.PUBLIC_URL.replace(/\/$/, "");
  const body = async (c: C) => {
    try {
      return (await c.req.json()) as Record<string, unknown>;
    } catch {
      return {};
    }
  };
  /** The signed-in user's workspace (set with the session). A request without one (an instance admin in none, on the
   *  instance's pages) has nothing of a workspace's to read or change. */
  const ws = (c: C): string => {
    const w = c.get("workspace");
    if (!w) throw new AdminError(403, "you're not a member of any workspace", { noWorkspace: true });
    return w;
  };
  /** `workspaceId` null: an instance-level row (the bootstrap, a new workspace, the media stores, the OAuth apps), in
   *  no workspace, which only instance admins read; left out, the request's workspace (none: the instance's). */
  const audit = (
    c: C,
    action: string,
    target: string | null,
    detail: unknown,
    userId?: string,
    workspaceId?: string | null,
  ) =>
    c.env.DB.prepare(
      "INSERT INTO audit (at, actor, action, target, detail, user_id, workspace_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )
      .bind(
        nowS(),
        `user:${userId ?? c.get("session")?.userId ?? "?"}`,
        action,
        noEmail(target),
        auditDetail(detail),
        userId ?? c.get("session")?.userId ?? null,
        workspaceId === undefined ? (c.get("workspace") ?? null) : workspaceId,
      )
      .run();
  const wrap = (fn: (c: C) => Promise<unknown>) => async (c: C) => {
    try {
      return c.json(await fn(c));
    } catch (e) {
      if (e instanceof AdminError) return c.json({ error: e.message, ...e.extra }, e.status);
      if (e instanceof ConnectError) return c.json({ error: e.message }, 400);
      if (e instanceof CryptoError) return c.json({ error: e.message }, 409);
      if (e instanceof NtfyError) return c.json({ error: e.message }, 400);
      if (e instanceof StoreError || e instanceof FolderError) return c.json({ error: e.message }, 400);
      if (e instanceof MemberError) return c.json({ error: e.message }, e.status);
      if (e instanceof InstanceAdminError) return c.json({ error: e.message }, e.status);
      if (e instanceof AcceptError) return c.json(e.answer, e.status);
      throw e;
    }
  };
  /** A provider's refusal (a bad token, a refused code) as the owner's error, not a server failure. */
  const providerSays = async <T>(run: () => Promise<T>) => {
    try {
      return await run();
    } catch (e) {
      if (e instanceof AdminError || e instanceof ConnectError || e instanceof CryptoError) throw e;
      throw new AdminError(400, (e as Error).message.slice(0, 300));
    }
  };
  /** Changes to who can do what need a passkey check from the last FRESH_S seconds (POST /admin-api/verify/…). */
  const fresh = (c: C) => {
    if (nowS() - c.get("session").verifiedAt > FRESH_S)
      throw new AdminError(403, "confirm with your passkey first", { verify: true });
  };
  /** Signs the user in; answers the workspace the new session works in (null: none yet), whose audit the sign-in goes
   *  to. */
  const signIn = async (c: C, userId: string) => {
    c.header(
      "Set-Cookie",
      sessionCookie(await createSession(c.env.DB, nowS(), { app: "dashboard", userId }), undefined, "dashboard"),
    );
    return (await sessionWorkspace(c.env.DB, { userId, workspaceId: null }, { notCreator: true }))?.workspaceId ?? null;
  };
  const bootstrapped = async (c: C) =>
    !!(await c.env.DB.prepare("SELECT 1 FROM users WHERE email IS NOT NULL LIMIT 1").first()) ||
    !!(await c.env.DB.prepare("SELECT 1 FROM settings WHERE key = 'bootstrap_done'").first());
  const userByEmail = (c: C, email: string) =>
    c.env.DB.prepare("SELECT id, email, name FROM users WHERE email = ?1")
      .bind(email.trim().toLowerCase())
      .first<{ id: string; email: string; name: string | null }>();
  const newRecoveryCodes = async (c: C, userId: string) => {
    const codes = Array.from({ length: 10 }, () => code(8));
    await c.env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?1").bind(userId).run();
    for (const k of codes)
      await c.env.DB.prepare("INSERT INTO recovery_codes (code_hash, user_id, created_at) VALUES (?1, ?2, ?3)")
        .bind(await sha256Hex(k), userId, nowS())
        .run();
    return codes;
  };

  // ---- signed out: the instance's state, the bootstrap, sign-in
  app.get(
    "/admin-api/state",
    wrap(async (c) => {
      const s = await validSession(c.env.DB, readCookie(c.req.header("Cookie"), "dashboard"), nowS(), "dashboard");
      const user = s
        ? await c.env.DB.prepare("SELECT id, email, name, theme FROM users WHERE id = ?1")
            .bind(s.userId)
            .first<{ id: string; email: string | null; name: string | null; theme: string | null }>()
        : null;
      // what the sidebar shows: the Instance group for instance admins; a creator is pointed at the app
      const where = s && (await sessionWorkspace(c.env.DB, s, { notCreator: true }));
      // the person as the workspace they're working in names them (their own name outside any)
      if (user && where) user.name = (await memberName(c.env.DB, user.id, where.workspaceId)) ?? user.name;
      return {
        bootstrapNeeded: !(await bootstrapped(c)),
        setupTokenSet: !!c.env.SETUP_TOKEN,
        signedIn: !!s,
        user,
        instanceAdmin: !!s && (where?.instanceAdmin ?? (await isInstanceAdmin(c.env.DB, s.userId))),
        role: where?.role ?? null,
        // where the session works, and the switcher's list (creators' memberships left out: they use the app)
        ...(await withIconUrls(
          c.env.DB,
          origin(c),
          where ? await workspaceRef(c.env.DB, where.workspaceId) : null,
          s ? await workspacesOf(c.env.DB, s.userId, { notCreator: true }) : [],
        )),
        // signed in, but in no workspace yet: the first run's (or a removed member's) "create one" / "ask for one"
        noWorkspace: !!s && !where,
        // an instance admin in none of them still has the Instance pages, once the instance has a workspace
        anyWorkspace: !!(await c.env.DB.prepare("SELECT 1 FROM workspaces LIMIT 1").first()),
        dryRun: c.env.DRY_RUN !== "0",
        publicUrl: origin(c),
      };
    }),
  );

  app.post(
    "/admin-api/bootstrap/options",
    wrap(async (c) => {
      const b = await body(c);
      if (await bootstrapped(c)) throw new AdminError(409, "this instance is already set up: sign in");
      if (!c.env.SETUP_TOKEN)
        throw new AdminError(409, "SETUP_TOKEN isn't set on the Worker (site/docs/deploy-cloudflare.md)");
      if ((await sha256Hex(String(b.token ?? "").trim())) !== (await sha256Hex(c.env.SETUP_TOKEN)))
        throw new AdminError(403, "that isn't the setup token");
      const email = String(b.email ?? "")
        .trim()
        .toLowerCase();
      const name = personName(b.name);
      if (!EMAIL.test(email)) throw new AdminError(400, "enter an email address");
      // the first person is an instance admin, made when their passkey is (verify): the id is handed out now, since
      // the passkey names its user
      const id = newUserId();
      return registrationOptions(
        c.env,
        c.env.RP_ID,
        nowS(),
        { bootstrap: true, userId: id, email, name },
        { id, email, name },
      );
    }),
  );

  app.post(
    "/admin-api/bootstrap/verify",
    wrap(async (c) => {
      const b = await body(c);
      let claimed: { userId?: string; email?: string; name?: string | null } = {};
      const ok = await verifyRegistration(
        c.env,
        verifiers,
        c.env.RP_ID,
        origin(c),
        String(b.challengeId ?? ""),
        b.response,
        String(b.device ?? "laptop").slice(0, 60),
        nowS(),
        async (data) => {
          const d = data as { bootstrap?: boolean; userId?: string; email?: string; name?: string | null } | null;
          if (!d?.bootstrap || !d.userId || !d.email) return false;
          // only once, even if two tabs race: the first to set the flag wins
          const won = await c.env.DB.prepare(
            "INSERT INTO settings (key, value, updated_at) VALUES ('bootstrap_done', ?1, ?2) ON CONFLICT (key) DO NOTHING RETURNING key",
          )
            .bind(JSON.stringify({ email: d.email }), nowS())
            .first();
          if (!won) return false;
          // before the passkey, which names them; in no workspace: they create the first one (POST /admin-api/workspaces)
          await createUser(
            c.env.DB,
            { id: d.userId, email: d.email, name: d.name ?? null, instanceAdmin: true },
            nowS(),
          );
          claimed = d;
          return true;
        },
      );
      if (!ok || !claimed.userId)
        throw new AdminError(400, "the passkey couldn't be created, or the instance was set up meanwhile");
      const id = claimed.userId;
      const recoveryCodes = await newRecoveryCodes(c, id);
      await signIn(c, id);
      // the person is the row's user and target: their email stays in users, not the audit (#142)
      await audit(c, "bootstrap", `user:${id}`, {}, id, null);
      return { signedIn: true, recoveryCodes };
    }),
  );

  app.post(
    "/admin-api/signin/options",
    wrap(async (c) => {
      const email = String((await body(c)).email ?? "");
      const u = EMAIL.test(email.trim()) ? await userByEmail(c, email) : null;
      // No passkeys listed, known email or not: the device offers its own (discoverable), and the answer doesn't tell
      // who has an account. Verify only takes a passkey of the email's user.
      return authenticationOptions(c.env, c.env.RP_ID, "login", { dashboard: true, userId: u?.id ?? null }, nowS());
    }),
  );

  app.post(
    "/admin-api/signin/verify",
    wrap(async (c) => {
      const b = await body(c);
      const r = await verifyAuthentication(
        c.env,
        verifiers,
        c.env.RP_ID,
        origin(c),
        String(b.challengeId ?? ""),
        "login",
        b.response as { id?: string },
        nowS(),
      );
      const d = r?.data as { dashboard?: boolean; userId?: string | null } | undefined;
      if (!r || !d?.dashboard || !d.userId || d.userId !== r.userId) throw new AdminError(401, "sign-in failed");
      // in the audit of the workspace the session lands in; an instance admin in none: the instance's
      await audit(c, "signin", `user:${r.userId}`, {}, r.userId, await signIn(c, r.userId));
      return { signedIn: true };
    }),
  );

  app.post(
    "/admin-api/signin/recovery",
    wrap(async (c) => {
      const b = await body(c);
      const email = String(b.email ?? "")
        .trim()
        .toLowerCase();
      // a recovery code is 40 bits and lasts until used: a few tries per email, whether or not the email is known
      const id = `recovery:${await sha256Hex(email)}`;
      if (!(await withinAttempts(c.env.DB, id, nowS(), RECOVERY_TRIES, RECOVERY_MIN)))
        throw new AdminError(429, `too many tries: wait ${RECOVERY_MIN} minutes`);
      const u = await userByEmail(c, email);
      const k = String(b.code ?? "")
        .trim()
        .toUpperCase();
      const used = u
        ? await c.env.DB.prepare(
            "UPDATE recovery_codes SET used_at = ?1 WHERE code_hash = ?2 AND user_id = ?3 AND used_at IS NULL RETURNING code_hash",
          )
            .bind(nowS(), await sha256Hex(k), u.id)
            .first()
        : null;
      if (!u || !used) throw new AdminError(401, "that email and recovery code don't match");
      // a recovery is what follows a lost or stolen device: its sessions end before this one starts
      await endOtherSessions(c.env.DB, u.id);
      await audit(c, "signin_recovery", `user:${u.id}`, {}, u.id, await signIn(c, u.id));
      return { signedIn: true, recovered: true };
    }),
  );

  app.post("/admin-api/signout", async (c) => {
    await endSession(c.env.DB, readCookie(c.req.header("Cookie"), "dashboard"));
    c.header("Set-Cookie", sessionCookie("x", 0, "dashboard"));
    return c.json({ signedIn: false });
  });

  // The provider sends the browser back here. The dashboard's cookie is SameSite=Strict, so it doesn't come along on
  // this cross-site redirect: the flow's single-use state says who started it, in which workspace and from which app
  // (core/connections.ts), and the flow's own cookie (SameSite=Lax, set by the start) that this is the browser that
  // started it. A flow started in the app goes back to the app's Settings; an unknown state to the dashboard.
  app.get("/admin-api/connect/:provider/callback", async (c) => {
    const provider = c.req.param("provider") ?? "";
    const browser = readOauthCookie(c.req.header("Cookie"));
    const back = (q: Record<string, string>, to: ConnectBack = "dashboard") =>
      c.redirect(
        `${origin(c)}${to === "app" ? "/#/settings" : "/dashboard/connections"}?${new URLSearchParams(q)}`,
        302,
      );
    try {
      const path = connectCallbackPath(c.env.PUBLIC_URL, provider);
      if (path) c.header("Set-Cookie", oauthCookie("x", path, 0)); // used once, whatever the outcome
      const r = await finishConnect(
        c.env,
        fetcher,
        provider,
        {
          code: c.req.query("code"),
          state: c.req.query("state"),
          error: c.req.query("error"),
          errorDescription: c.req.query("error_description") ?? c.req.query("error_reason"),
        },
        browser,
        nowS(),
      );
      await audit(
        c,
        "connect",
        r.connectionId,
        { provider, accounts: r.accounts.map((a) => a.id) },
        r.userId,
        r.workspaceId,
      );
      return back({ connected: r.label, accounts: String(r.accounts.length) }, r.back);
    } catch (e) {
      const hint: Record<string, string> = e instanceof ConnectError && e.hint ? { hint: e.hint } : {};
      return back(
        { error: (e as Error).message.slice(0, 300), ...hint },
        e instanceof ConnectError ? e.back : undefined,
      );
    }
  });

  // Google's way back from Connect Google Drive (the media store): like the providers' callback above, the state says
  // who started it and the flow's cookie that it's back in the same browser.
  app.get("/admin-api/media-stores/drive/callback", async (c) => {
    const browser = readOauthCookie(c.req.header("Cookie"));
    const back = (q: Record<string, string>, page = "admin/media") =>
      c.redirect(`${origin(c)}/dashboard/${page}?${new URLSearchParams(q)}`, 302);
    try {
      c.header("Set-Cookie", oauthCookie("x", callbackPath(driveRedirectUri(c.env.PUBLIC_URL)), 0));
      const r = await finishDriveConnect(
        c.env,
        fetcher,
        {
          code: c.req.query("code"),
          state: c.req.query("state"),
          error: c.req.query("error"),
          errorDescription: c.req.query("error_description"),
        },
        browser,
        nowS(),
      );
      // a workspace's own Drive is that workspace's row and comes back to its Settings, the instance's to the Media page
      if (r.workspaceId) await audit(c, "workspace_store_set", "drive", { connected: true }, r.userId, r.workspaceId);
      else await audit(c, "media_store_save", "drive", { connected: true }, r.userId, null);
      return back({ connected: "drive" }, r.workspaceId ? "settings/media" : "admin/media");
    } catch (e) {
      // a workspace's flow comes back to its Settings (the media page is the instance admins'); before the state is read
      // the flow is unknown and the error goes where it always went
      const workspaceId = (e as { workspaceId?: string | null }).workspaceId;
      return back({ error: (e as Error).message.slice(0, 300) }, workspaceId ? "settings/media" : "admin/media");
    }
  });

  // ---- accepting an invite (pwa/invite.ts), signed out: admins and editors join here, creators in the app (a
  // creator's invite answers here like any unusable one)
  app.get(
    "/admin-api/invite/:token",
    wrap(async (c) => invitePreview(c.env, c.req.param("token") ?? "", nowS(), DASHBOARD_ROLES)),
  );
  app.post(
    "/admin-api/invite/:token/options",
    wrap(async (c) => inviteOptions(c.env, c.req.param("token") ?? "", (await body(c)).name, nowS(), DASHBOARD_ROLES)),
  );
  app.post(
    "/admin-api/invite/:token/verify",
    wrap(async (c) => {
      const j = await inviteVerify(
        c.env,
        verifiers,
        origin(c),
        c.req.param("token") ?? "",
        await body(c),
        nowS(),
        DASHBOARD_ROLES,
      );
      // a new person gets their recovery codes, as the first one did; either way they work in the workspace joined
      const recoveryCodes = j.isNew ? await newRecoveryCodes(c, j.userId) : undefined;
      const token = await createSession(c.env.DB, nowS(), { app: "dashboard", userId: j.userId });
      await setSessionWorkspace(c.env.DB, token, j.workspaceId);
      c.header("Set-Cookie", sessionCookie(token, undefined, "dashboard"));
      await audit(c, "invite_accept", `user:${j.userId}`, { role: j.role, isNew: j.isNew }, j.userId, j.workspaceId);
      return { signedIn: true, role: j.role, ...(recoveryCodes ? { recoveryCodes } : {}) };
    }),
  );

  // ---- everything else needs a dashboard session, and the role its page asks for (AREAS, tagged by the router)
  for (const [name, area] of Object.entries(AREAS))
    app.use(`/admin-api/${name}/*`, async (c, next) => {
      c.set("area", area);
      await next();
    });
  app.use("/admin-api/*", async (c, next) => {
    const token = readCookie(c.req.header("Cookie"), "dashboard");
    const s = await validSession(c.env.DB, token, nowS(), "dashboard");
    if (!s || !token) return c.json({ error: "sign in" }, 401);
    const area = c.get("area") ?? {};
    // Everything below works in the session's workspace (core/workspaces.ts sessionWorkspace), with the role it has
    // there. An instance admin without one still reaches the instance's own pages.
    const where = await sessionWorkspace(c.env.DB, s, { notCreator: true });
    const instanceAdmin = where?.instanceAdmin ?? (await isInstanceAdmin(c.env.DB, s.userId));
    if (!where && !area.own && !(instanceAdmin && (area.instance || area.noWorkspace)))
      return c.json({ error: "you're not a member of any workspace", noWorkspace: true }, 403);
    c.set("session", s);
    c.set("token", token);
    if (where) c.set("workspace", where.workspaceId);
    c.set("role", where?.role ?? "");
    c.set("instanceAdmin", instanceAdmin);
    await next();
  });
  app.use("/admin-api/*", async (c, next) => {
    const area = c.get("area") ?? {};
    const instanceAdmin = c.get("instanceAdmin");
    // a creator works in the app; the sign-in state and signing out are answered above
    if (c.get("role") === "creator" && !instanceAdmin)
      return c.json({ error: "creators use the Bongsu app", app: true }, 403);
    if (area.instance && !instanceAdmin) return c.json({ error: "only an instance admin can do this" }, 403);
    const admin = c.get("role") === "admin" || instanceAdmin;
    if (!admin && c.req.method !== "GET" && area.managing)
      return c.json({ error: "only an admin of the workspace can change this" }, 403);
    if (!admin && area.notEditors) return c.json({ error: "only an admin of the workspace can see this" }, 403);
    await next();
  });

  // A fresh passkey check, for the changes that ask for one.
  app.post(
    "/admin-api/verify/options",
    wrap(async (c) =>
      authenticationOptions(
        c.env,
        c.env.RP_ID,
        "login",
        { verify: c.get("session").userId },
        nowS(),
        c.get("session").userId,
      ),
    ),
  );
  app.post(
    "/admin-api/verify/verify",
    wrap(async (c) => {
      const b = await body(c);
      const r = await verifyAuthentication(
        c.env,
        verifiers,
        c.env.RP_ID,
        origin(c),
        String(b.challengeId ?? ""),
        "login",
        b.response as { id?: string },
        nowS(),
        c.get("session").userId,
      );
      const d = r?.data as { verify?: string } | undefined;
      if (!r || d?.verify !== c.get("session").userId || r.userId !== c.get("session").userId)
        throw new AdminError(401, "the passkey check failed");
      await markVerified(c.env.DB, c.get("token"), nowS());
      return { verified: true };
    }),
  );

  app.get(
    "/admin-api/overview",
    wrap(async (c) => {
      const db = c.env.DB;
      const count = async (sql: string, ...v: unknown[]) =>
        (
          await db
            .prepare(sql)
            .bind(...v)
            .first<{ n: number }>()
        )?.n ?? 0;
      const conns = await db
        .prepare("SELECT status, COUNT(*) AS n FROM connections WHERE workspace_id = ?1 GROUP BY status")
        .bind(ws(c))
        .all<{ status: string; n: number }>();
      const uid = c.get("session").userId;
      const connections = conns.results.reduce((n, r) => n + r.n, 0);
      return {
        dryRun: c.env.DRY_RUN !== "0",
        // The first-run checklist (Get started), read from the data itself: nothing stores its progress.
        setup: {
          // the seeded row has updated_at 0; saving the settings sets it
          timezone:
            (await count(
              "SELECT COUNT(*) AS n FROM workspace_settings WHERE workspace_id = ?1 AND updated_at > 0",
              ws(c),
            )) > 0,
          // a Composio connection needs no app of the owner's
          oauthApp: connections > 0 || (await readyAppIds(c.env.DB, ws(c))).size > 0,
          // the instance's own store, the default of every workspace without one; a workspace's bucket doesn't count
          mediaStore: (await count("SELECT COUNT(*) AS n FROM media_store WHERE workspace_id IS NULL")) > 0,
          connection: connections > 0,
          device:
            (await count(
              `SELECT (SELECT COUNT(*) FROM sessions WHERE user_id = ?1 AND app = 'pwa')
                    + (SELECT COUNT(*) FROM push_subs WHERE user_id = ?1) AS n`,
              uid,
            )) > 0,
        },
        accounts: await count(
          "SELECT COUNT(*) AS n FROM accounts WHERE status = 'active' AND workspace_id = ?1",
          ws(c),
        ),
        connections: Object.fromEntries(conns.results.map((r) => [r.status, r.n])),
        keys: await count(
          "SELECT COUNT(*) AS n FROM api_keys WHERE revoked_at IS NULL AND user_id IS NULL AND workspace_id = ?1",
          ws(c),
        ),
        passkeys: await count("SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?1", uid),
        recoveryCodesLeft: await count(
          "SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ?1 AND used_at IS NULL",
          uid,
        ),
        // the app's Needs you rule: no approval, or one for another time
        waitingApproval: await waitingApproval(db, ws(c), nowS()),
      };
    }),
  );

  // ---- agent keys
  app.get(
    "/admin-api/keys",
    wrap(async (c) => {
      const r = await c.env.DB.prepare(
        "SELECT id, name, scopes, created_at, last_used_at, revoked_at, created_by FROM api_keys WHERE workspace_id = ?1 AND user_id IS NULL ORDER BY revoked_at IS NOT NULL, created_at DESC",
      )
        .bind(ws(c))
        .all<{
          id: string;
          name: string;
          scopes: string;
          created_at: number;
          last_used_at: number | null;
          revoked_at: number | null;
          created_by: string | null;
        }>();
      return { scopes: SCOPES, keys: r.results.map((k) => ({ ...k, scopes: JSON.parse(k.scopes) as string[] })) };
    }),
  );
  app.post(
    "/admin-api/keys",
    wrap(async (c) => {
      fresh(c);
      const b = await body(c);
      const name = String(b.name ?? "")
        .trim()
        .slice(0, 60);
      const scopes = Array.isArray(b.scopes) ? b.scopes.map(String) : [];
      if (!name) throw new AdminError(400, "name the key (e.g. the agent or machine using it)");
      if (!scopes.length || scopes.some((s) => !SCOPES.includes(s as (typeof SCOPES)[number])))
        throw new AdminError(400, `scopes: one or more of ${SCOPES.join(", ")}`);
      const key = `bongsu_${randomToken(24)
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 32)
        .padEnd(32, "x")}`;
      const id = `k_${randomToken(9)}`;
      await c.env.DB.prepare(
        "INSERT INTO api_keys (id, name, key_hash, scopes, created_at, workspace_id, created_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
      )
        .bind(id, name, await sha256Hex(key), JSON.stringify(scopes), nowS(), ws(c), c.get("session").userId)
        .run();
      await audit(c, "key_create", id, { name, scopes });
      return { id, key, name, scopes };
    }),
  );
  app.post(
    "/admin-api/keys/:id/revoke",
    wrap(async (c) => {
      fresh(c);
      const id = c.req.param("id") ?? "";
      const r = await c.env.DB.prepare(
        "UPDATE api_keys SET revoked_at = ?1 WHERE id = ?2 AND workspace_id = ?3 AND user_id IS NULL AND revoked_at IS NULL RETURNING name",
      )
        .bind(nowS(), id, ws(c))
        .first<{ name: string }>();
      if (!r) throw new AdminError(404, "no active key with that id");
      await audit(c, "key_revoke", id, { name: r.name });
      return { id, revoked: true };
    }),
  );

  // ---- CLI tokens: the signed-in person's own, acting as them with their role's rights (agent/auth.ts ROLE_SCOPES)
  const role = async (c: C) => c.get("role");
  app.get(
    "/admin-api/tokens",
    wrap(async (c) => {
      const r = await c.env.DB.prepare(
        `SELECT id, name, created_at, last_used_at, expires_at, revoked_at FROM api_keys
         WHERE user_id = ?1 AND workspace_id = ?2 ORDER BY revoked_at IS NOT NULL, created_at DESC`,
      )
        .bind(c.get("session").userId, ws(c))
        .all();
      return { rights: scopesOf(await role(c), c.get("instanceAdmin")), days: TOKEN_DAYS, tokens: r.results };
    }),
  );
  app.post(
    "/admin-api/tokens",
    wrap(async (c) => {
      fresh(c);
      const b = await body(c);
      const name = String(b.name ?? "")
        .trim()
        .slice(0, 60);
      const days = Number(b.days ?? 90);
      if (!name) throw new AdminError(400, "name the token (e.g. the computer it's for)");
      if (!(TOKEN_DAYS as readonly number[]).includes(days))
        throw new AdminError(400, `lasts ${TOKEN_DAYS.join(", ")} days`);
      if (!(await role(c))) throw new AdminError(403, "you're not a member of this workspace");
      const token = `bongsu_cli_${randomToken(24)
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 32)
        .padEnd(32, "x")}`;
      const id = `t_${randomToken(9)}`;
      const expiresAt = nowS() + days * 86400;
      await c.env.DB.prepare(
        `INSERT INTO api_keys (id, name, key_hash, scopes, created_at, workspace_id, created_by, user_id, expires_at)
         VALUES (?1, ?2, ?3, '[]', ?4, ?5, ?6, ?6, ?7)`,
      )
        .bind(id, name, await sha256Hex(token), nowS(), ws(c), c.get("session").userId, expiresAt)
        .run();
      await audit(c, "token_create", id, { name, days });
      return { id, token, name, expiresAt };
    }),
  );
  app.post(
    "/admin-api/tokens/:id/revoke",
    wrap(async (c) => {
      fresh(c);
      const id = c.req.param("id") ?? "";
      const r = await c.env.DB.prepare(
        "UPDATE api_keys SET revoked_at = ?1 WHERE id = ?2 AND user_id = ?3 AND revoked_at IS NULL RETURNING name",
      )
        .bind(nowS(), id, c.get("session").userId)
        .first<{ name: string }>();
      if (!r) throw new AdminError(404, "no active token of yours with that id");
      await audit(c, "token_revoke", id, { name: r.name });
      return { id, revoked: true };
    }),
  );

  // ---- members and invites (AREAS: managing, the workspace's admins and the instance admins)
  /** An invite's id in the lists: the start of its token's hash (the link itself comes from Copy link, below). */
  const INVITE_ID = "substr(token_hash, 1, 16)";
  /** A workspace's people as its Members page lists them (instance admins left out, #139) and its pending invites:
   *  the Members page's own, and an instance admin's look at any workspace (its detail page, #140). */
  const peopleIn = async (c: C, workspaceId: string) => {
    const members = await c.env.DB.prepare(
      // instance admins aren't listed (#139): they can act in every workspace without being its members
      `SELECT u.id, u.email, m.display_name, m.role FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.workspace_id = ?1 AND u.instance_admin = 0 ORDER BY m.role, u.email, u.id`,
    )
      .bind(workspaceId)
      .all<{ id: string; email: string | null; display_name: string | null; role: string }>();
    const names = await memberNames(
      c.env.DB,
      members.results.map((m) => m.id),
      workspaceId,
    );
    const invites = await c.env.DB.prepare(
      `SELECT ${INVITE_ID} AS id, email, role, expires_at, token_enc IS NOT NULL AS kept FROM invites
       WHERE workspace_id = ?1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?2 ORDER BY created_at`,
    )
      .bind(workspaceId, nowS())
      .all<{ id: string; email: string; role: string; expires_at: number; kept: number | boolean }>();
    return {
      members: members.results.map((m) => ({
        userId: m.id,
        email: m.email,
        // the name shown in this workspace; displayName is the workspace's own (null: the person's name shows)
        name: names.get(m.id) ?? null,
        displayName: m.display_name,
        role: m.role,
      })),
      invites: invites.results.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        expiresAt: i.expires_at,
        // its link can be copied again (a boolean on Postgres, 0/1 on SQLite)
        copyable: Number(i.kept) === 1,
      })),
    };
  };
  app.get(
    "/admin-api/members",
    wrap((c) => peopleIn(c, ws(c))),
  );
  /** A role from a request, or a 400. */
  const roleOf = (v: unknown) => {
    const r = String(v ?? "");
    if (!isRole(r)) throw new AdminError(400, "role: admin, editor or creator");
    return r;
  };
  app.post(
    "/admin-api/invites",
    wrap(async (c) => {
      fresh(c);
      const b = await body(c);
      const email = String(b.email ?? "")
        .trim()
        .toLowerCase();
      if (!EMAIL.test(email)) throw new AdminError(400, "enter an email address");
      const role = roleOf(b.role);
      // only this workspace's members are looked at: an admin learns nothing about other workspaces' people
      const member = await c.env.DB.prepare(
        "SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ?1 AND u.email = ?2",
      )
        .bind(ws(c), email)
        .first();
      if (member) throw new AdminError(409, "they're already a member: change their role instead");
      const r = await createInvite(
        c.env,
        fetcher,
        { workspaceId: ws(c), email, role, invitedBy: c.get("session").userId },
        nowS(),
      );
      await audit(c, "invite_create", `invite:${r.id}`, { role, mailed: r.mailed });
      return { url: r.url, mailed: r.mailed };
    }),
  );
  // A pending invite's link again, to copy: like making one, a fresh passkey check, and in the audit (the invite's
  // workspace's). The Members page's, and an instance admin's for any workspace (#140).
  const inviteLink = async (c: C, workspaceId: string, id: string) => {
    fresh(c);
    const r = await c.env.DB.prepare(
      `SELECT email, role, token_enc FROM invites WHERE ${INVITE_ID} = ?1 AND workspace_id = ?2 AND used_at IS NULL
         AND revoked_at IS NULL AND expires_at > ?3`,
    )
      .bind(id, workspaceId, nowS())
      .first<{ email: string; role: string; token_enc: string | null }>();
    if (!r) throw new AdminError(404, "no pending invite with that id");
    const url = await keptInviteUrl(c.env, { role: r.role, stored: r.token_enc });
    if (!url) throw new AdminError(409, "this invite's link wasn't kept: revoke it and invite them again");
    await audit(c, "invite_link_copy", `invite:${id}`, { role: r.role }, undefined, workspaceId);
    return { url };
  };
  const revokeInvite = async (c: C, workspaceId: string, id: string) => {
    fresh(c);
    const r = await c.env.DB.prepare(
      `UPDATE invites SET revoked_at = ?1 WHERE ${INVITE_ID} = ?2 AND workspace_id = ?3 AND used_at IS NULL
         AND revoked_at IS NULL RETURNING email, role`,
    )
      .bind(nowS(), id, workspaceId)
      .first<{ email: string; role: string }>();
    if (!r) throw new AdminError(404, "no pending invite with that id");
    await audit(c, "invite_revoke", `invite:${id}`, { role: r.role }, undefined, workspaceId);
    return { revoked: true };
  };
  app.post(
    "/admin-api/invites/:id/link",
    wrap((c) => inviteLink(c, ws(c), c.req.param("id") ?? "")),
  );
  app.post(
    "/admin-api/invites/:id/revoke",
    wrap((c) => revokeInvite(c, ws(c), c.req.param("id") ?? "")),
  );
  app.post(
    "/admin-api/members/:userId",
    wrap(async (c) => {
      fresh(c);
      const userId = c.req.param("userId") ?? "";
      const role = roleOf((await body(c)).role);
      await setRole(c.env.DB, ws(c), userId, role, { instanceAdmin: c.get("instanceAdmin") }, nowS());
      await audit(c, "member_role", `user:${userId}`, { role });
      return { userId, role };
    }),
  );
  // The name this workspace shows for a member (their own name stays theirs): the workspace's admins', like the rest
  // of the members page. Another workspace's people are a 404.
  app.post(
    "/admin-api/members/:userId/name",
    wrap(async (c) => {
      const userId = c.req.param("userId") ?? "";
      const name = personName((await body(c)).name);
      if (!(await setDisplayName(c.env.DB, ws(c), userId, name))) throw new AdminError(404, "not a member here");
      await audit(c, "member_name", `user:${userId}`, { name });
      return { userId, displayName: name };
    }),
  );
  app.post(
    "/admin-api/members/:userId/remove",
    wrap(async (c) => {
      fresh(c);
      const userId = c.req.param("userId") ?? "";
      await removeMember(c.env.DB, ws(c), userId, { instanceAdmin: c.get("instanceAdmin") }, nowS());
      await audit(c, "member_remove", `user:${userId}`, {});
      return { userId, removed: true };
    }),
  );

  // ---- the person's own page (AREAS: me): their name, and the workspaces they're a member of, each with their role
  // and a way to leave
  app.get(
    "/admin-api/me",
    wrap(async (c) => {
      const uid = c.get("session").userId;
      const u = await c.env.DB.prepare("SELECT email, name, theme FROM users WHERE id = ?1")
        .bind(uid)
        .first<{ email: string | null; name: string | null; theme: string | null }>();
      const ws = await c.env.DB.prepare(
        `SELECT w.id, w.name, m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id
         WHERE m.user_id = ?1 AND w.archived_at IS NULL ORDER BY w.name, w.id`,
      )
        .bind(uid)
        .all<{ id: string; name: string; role: string }>();
      return { email: u?.email ?? null, name: u?.name ?? null, theme: u?.theme ?? null, workspaces: ws.results };
    }),
  );
  // Their theme, shared with the app (light, dark, or system: the device's), so it follows them to every device.
  app.post(
    "/admin-api/me/theme",
    wrap(async (c) => {
      let theme: Theme;
      try {
        theme = themeOf((await body(c)).theme);
      } catch (e) {
        throw new AdminError(400, (e as Error).message);
      }
      await setUserTheme(c.env.DB, c.get("session").userId, theme);
      return { theme };
    }),
  );
  app.post(
    "/admin-api/me/name",
    wrap(async (c) => {
      const uid = c.get("session").userId;
      const name = personName((await body(c)).name);
      await setUserName(c.env.DB, uid, name);
      await audit(c, "user_name", `user:${uid}`, { name });
      return { name };
    }),
  );
  // Deleting their own account (#143), once they're in no workspace and not the last instance admin: a fresh passkey
  // check and their email typed again. Signed out everywhere (their sessions go); the instance's audit records it,
  // with no email.
  app.post(
    "/admin-api/me/delete",
    wrap(async (c) => {
      fresh(c);
      const uid = c.get("session").userId;
      const u = await c.env.DB.prepare("SELECT email FROM users WHERE id = ?1")
        .bind(uid)
        .first<{ email: string | null }>();
      const typed = String((await body(c)).email ?? "")
        .trim()
        .toLowerCase();
      if (!u?.email || typed !== u.email) throw new AdminError(400, "type your email to confirm");
      try {
        await deleteAccount(c.env.DB, uid, nowS());
      } catch (e) {
        if (e instanceof AccountError) throw new AdminError(e.status, e.message);
        throw e;
      }
      await audit(c, "account_delete", `user:${uid}`, {}, uid, null);
      return { deleted: true };
    }),
  );
  // Leaving one of their workspaces (pwa/session.ts leaveWorkspace): refused for its last admin (409), 404 when they
  // aren't a member there. The row goes in the left workspace's audit, where its admins see it.
  app.post(
    "/admin-api/me/workspaces/:id/leave",
    wrap(async (c) => {
      const id = c.req.param("id") ?? "";
      const me = c.get("session").userId;
      await leaveWorkspace(c.env.DB, c.get("token"), me, id, nowS());
      await audit(c, "member_leave", `user:${me}`, {}, me, id);
      return { left: id };
    }),
  );

  // ---- devices and passkeys
  app.get(
    "/admin-api/passkeys",
    wrap(async (c) => {
      const uid = c.get("session").userId;
      const keys = await c.env.DB.prepare(
        "SELECT id, name, created_at, last_used_at FROM passkeys WHERE user_id = ?1 ORDER BY created_at",
      )
        .bind(uid)
        .all<{ id: string; name: string | null; created_at: number; last_used_at: number | null }>();
      const devices = await c.env.DB.prepare(
        "SELECT device, created_at FROM push_subs WHERE user_id = ?1 ORDER BY created_at",
      )
        .bind(uid)
        .all<{ device: string | null; created_at: number }>();
      const me = await c.env.DB.prepare("SELECT alert_mail FROM users WHERE id = ?1")
        .bind(uid)
        .first<{ alert_mail: number }>();
      return {
        passkeys: keys.results.map((k) => ({ ...k, id: k.id, short: k.id.slice(0, 8) })),
        devices: devices.results,
        alertMail: !!me?.alert_mail,
      };
    }),
  );
  // The person's own switch for the alert emails (a connection or a media store that broke): every workspace and the
  // instance alike. Off, the push and the dashboard notice still go out.
  app.post(
    "/admin-api/alert-mail",
    wrap(async (c) => {
      const { on } = await body(c);
      if (typeof on !== "boolean") throw new AdminError(400, "on must be true or false");
      await c.env.DB.prepare("UPDATE users SET alert_mail = ?1 WHERE id = ?2")
        .bind(on ? 1 : 0, c.get("session").userId)
        .run();
      await audit(c, "alert_mail", null, { on });
      return { alertMail: on };
    }),
  );
  // Add a device: a one-time code (and its link, for a QR code) the device opens to create its passkey and sign in.
  app.post(
    "/admin-api/devices",
    wrap(async (c) => {
      fresh(c);
      const k = code(12);
      const hash = await sha256Hex(k);
      await c.env.DB.prepare("INSERT INTO setup_codes (code_hash, expires_at, user_id) VALUES (?1, ?2, ?3)")
        .bind(hash, nowS() + DEVICE_CODE_S, c.get("session").userId)
        .run();
      await audit(c, "device_code", null, {});
      return {
        id: hash.slice(0, 16),
        code: k,
        link: `${origin(c)}/#/setup?code=${encodeURIComponent(k)}`,
        expiresAt: nowS() + DEVICE_CODE_S,
      };
    }),
  );
  app.get(
    "/admin-api/devices/:id",
    wrap(async (c) => {
      const r = await c.env.DB.prepare(
        "SELECT used_at, expires_at FROM setup_codes WHERE substr(code_hash, 1, 16) = ?1 AND user_id = ?2",
      )
        .bind(c.req.param("id") ?? "", c.get("session").userId)
        .first<{ used_at: number | null; expires_at: number }>();
      if (!r) throw new AdminError(404, "no such code");
      return { used: r.used_at !== null, expired: r.used_at === null && r.expires_at < nowS() };
    }),
  );
  // Another passkey for this user, on this computer (or a security key).
  app.post(
    "/admin-api/passkeys/options",
    wrap(async (c) => {
      fresh(c);
      const u = await c.env.DB.prepare("SELECT id, email, name FROM users WHERE id = ?1")
        .bind(c.get("session").userId)
        .first<{ id: string; email: string | null; name: string | null }>();
      return registrationOptions(c.env, c.env.RP_ID, nowS(), { userId: u!.id, addPasskey: true }, u!);
    }),
  );
  app.post(
    "/admin-api/passkeys/verify",
    wrap(async (c) => {
      fresh(c);
      const b = await body(c);
      const uid = c.get("session").userId;
      const ok = await verifyRegistration(
        c.env,
        verifiers,
        c.env.RP_ID,
        origin(c),
        String(b.challengeId ?? ""),
        b.response,
        String(b.name ?? "passkey").slice(0, 60),
        nowS(),
        async (data) => (data as { userId?: string; addPasskey?: boolean } | null)?.userId === uid,
        uid,
      );
      if (!ok) throw new AdminError(400, "the passkey couldn't be added");
      await audit(c, "passkey_add", null, { name: b.name ?? "passkey" });
      return { added: true };
    }),
  );
  app.post(
    "/admin-api/passkeys/:id/rename",
    wrap(async (c) => {
      const name = String((await body(c)).name ?? "")
        .trim()
        .slice(0, 60);
      if (!name) throw new AdminError(400, "a name, please");
      const r = await c.env.DB.prepare("UPDATE passkeys SET name = ?1 WHERE id = ?2 AND user_id = ?3 RETURNING id")
        .bind(name, c.req.param("id") ?? "", c.get("session").userId)
        .first();
      if (!r) throw new AdminError(404, "no such passkey");
      return { renamed: true };
    }),
  );
  app.post(
    "/admin-api/passkeys/:id/revoke",
    wrap(async (c) => {
      fresh(c);
      const uid = c.get("session").userId;
      const id = c.req.param("id") ?? "";
      // the "keep one" rule inside the delete itself: two revokes at once can't both pass a count made before
      const r = await c.env.DB.prepare(
        `DELETE FROM passkeys WHERE id = ?1 AND user_id = ?2
           AND (SELECT COUNT(*) FROM passkeys WHERE user_id = ?2) > 1 RETURNING name`,
      )
        .bind(id, uid)
        .first<{ name: string | null }>();
      if (!r) {
        const mine = await c.env.DB.prepare("SELECT 1 FROM passkeys WHERE id = ?1 AND user_id = ?2")
          .bind(id, uid)
          .first();
        throw mine
          ? new AdminError(409, "that's your only passkey: add another one first")
          : new AdminError(404, "no such passkey");
      }
      // the device it was on may be lost: every other session of theirs ends, this one stays
      await endOtherSessions(c.env.DB, uid, c.get("token"));
      await audit(c, "passkey_revoke", null, { name: r.name });
      return { revoked: true };
    }),
  );
  app.post(
    "/admin-api/recovery-codes",
    wrap(async (c) => {
      fresh(c);
      const recoveryCodes = await newRecoveryCodes(c, c.get("session").userId);
      await audit(c, "recovery_codes", null, {});
      return { recoveryCodes };
    }),
  );

  // ---- accounts and connections
  /** An account's effective caption rules with its platform's defaults, or null where the platform lints nothing
   *  (no formats, or defaults that check nothing: tuning them would have no effect). */
  const accountCaptionRules = (a: Account) => {
    const p = platform(a.platform);
    if (!p?.formats.length || JSON.stringify(p.lintDefaults) === JSON.stringify(NO_LINT)) return null;
    return { ...captionRules(p, a), defaults: p.lintDefaults };
  };
  /** A YouTube channel's defaults (accounts.settings.youtube, read by core's youtubeSettings); null for other platforms. */
  const accountYoutube = (a: Account) => {
    if (a.platform !== "youtube") return null;
    const y = (a.settings.youtube ?? {}) as Record<string, unknown>;
    return {
      madeForKids: typeof y.madeForKids === "boolean" ? y.madeForKids : null,
      category: typeof y.category === "string" ? y.category : null,
    };
  };
  const YOUTUBE_HELP = "YouTube defaults: madeForKids true/false, category a number such as 22";
  /** A change to the channel's defaults, checked with the platform's own option rules (only these two keys are
   *  defaults; privacy is per video). Merged into what is stored, a null field dropped. */
  const mergeYoutube = (acc: Account, v: unknown) => {
    const p = platform(acc.platform);
    if (!p || acc.platform !== "youtube") throw new AdminError(400, "only a YouTube channel has YouTube defaults");
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new AdminError(400, YOUTUBE_HELP);
    const given = v as Record<string, unknown>;
    if (Object.keys(given).some((k) => k !== "madeForKids" && k !== "category"))
      throw new AdminError(400, YOUTUBE_HELP);
    let valid: Record<string, unknown>;
    try {
      valid = validateOptions(p, "video", given);
    } catch (e) {
      if (e instanceof OptionsError) throw new AdminError(400, `${YOUTUBE_HELP} (${e.message})`);
      throw e;
    }
    const was = acc.settings.youtube;
    const next: Record<string, unknown> = was && typeof was === "object" ? { ...(was as object) } : {};
    for (const k of Object.keys(given)) {
      if (k in valid) next[k] = valid[k];
      else delete next[k];
    }
    return next;
  };
  const CAPTION_RULES_HELP = "caption rules: hashtagMax 0–30, foldChars 50–500, languageChecks true/false";
  /** A change to the owner's overrides: each present field checked (so a stray value can't reach the lint), null
   *  meaning "back to the platform's default". Fields not sent are left as they are. */
  const parseCaptionRules = (v: unknown): { [K in keyof LintRules]?: LintRules[K] | null } => {
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new AdminError(400, CAPTION_RULES_HELP);
    const o = v as Record<string, unknown>;
    const out: { [K in keyof LintRules]?: LintRules[K] | null } = {};
    const int = (k: "hashtagMax" | "foldChars", min: number, max: number) => {
      if (!(k in o) || o[k] === undefined) return;
      if (o[k] === null) out[k] = null;
      else if (typeof o[k] !== "number" || !Number.isInteger(o[k]) || o[k] < min || o[k] > max)
        throw new AdminError(400, CAPTION_RULES_HELP);
      else out[k] = o[k];
    };
    int("hashtagMax", 0, 30);
    int("foldChars", 50, 500);
    if ("languageChecks" in o && o.languageChecks !== undefined) {
      if (o.languageChecks !== null && typeof o.languageChecks !== "boolean")
        throw new AdminError(400, CAPTION_RULES_HELP);
      out.languageChecks = o.languageChecks;
    }
    return out;
  };
  /** The account's overrides with a change applied: a null field is dropped, the rest stays. */
  const mergeCaptionRules = (acc: Account, change: ReturnType<typeof parseCaptionRules>) => {
    const was = acc.settings.captionRules;
    const next: Record<string, unknown> = was && typeof was === "object" ? { ...(was as object) } : {};
    for (const [k, v] of Object.entries(change)) {
      if (v === null) delete next[k];
      else next[k] = v;
    }
    return next;
  };
  const FOLLOW_UP_HELP =
    "follow-up: metric views/likes/shares/follows, threshold 1–1000000000, withinHours 1–168, action repost (with to) or comment (with text)";
  /** The whole rule (its fields depend on each other, and the dashboard saves them together); null turns it off. */
  const parseFollowUp = (acc: Account, v: unknown, accounts: Account[]) => {
    if (v === null) return null;
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new AdminError(400, FOLLOW_UP_HELP);
    const o = v as Record<string, unknown>;
    const { metric, threshold, withinHours, action } = o;
    const whole = (n: unknown, max: number) => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= max;
    if (!FOLLOW_UP_METRICS.includes(metric as never) || !whole(threshold, 1e9) || !whole(withinHours, 168))
      throw new AdminError(400, FOLLOW_UP_HELP);
    // stats are collected from Instagram and YouTube only, and YouTube reports no shares: such a rule could never fire
    if (acc.platform !== "instagram" && acc.platform !== "youtube")
      throw new AdminError(400, "no stats are collected from this platform, so a rule would never apply");
    if (acc.platform === "youtube" && metric === "shares") throw new AdminError(400, "YouTube doesn't report shares");
    const base = { metric, threshold, withinHours, action, since: nowS() };
    if (action === "repost") {
      const to = accounts.find((a) => a.id === o.to && a.status === "active");
      if (!to || to.id === acc.id || !platform(to.platform)?.formats.length)
        throw new AdminError(400, "pick another active account of this workspace to repost to");
      return { ...base, to: to.id };
    }
    if (action !== "comment") throw new AdminError(400, FOLLOW_UP_HELP);
    if (!platform(acc.platform)?.features.commentOnExisting)
      throw new AdminError(400, "this platform can't comment on a published post");
    const text = typeof o.text === "string" ? o.text.trim() : "";
    if (!text || text.length > 2000) throw new AdminError(400, "the comment's text: 1–2000 characters");
    return { ...base, text };
  };
  app.get(
    "/admin-api/accounts",
    wrap(async (c) => ({
      platforms: platforms().map(describePlatform),
      accounts: (await listAccounts(c.env.DB, { workspaceId: ws(c), all: true })).map((a) => ({
        id: a.id,
        platform: a.platform,
        handle: a.handle,
        name: a.displayName ?? a.handle,
        status: a.status,
        connection: a.connection
          ? {
              id: a.connection.id,
              provider: a.connection.provider,
              label: a.connection.label,
              status: a.connection.status,
            }
          : null,
        trialReels: platform(a.platform)?.features.trial ? { eligible: trialEligible(a), on: trialDefaultOn(a) } : null,
        captionRules: accountCaptionRules(a),
        followUp: followUpRule(a),
        youtube: accountYoutube(a),
      })),
    })),
  );
  app.post(
    "/admin-api/accounts/:id",
    wrap(async (c) => {
      const id = c.req.param("id") ?? "";
      const b = await body(c);
      const accounts = await listAccounts(c.env.DB, { workspaceId: ws(c), all: true });
      const acc = accounts.find((a) => a.id === id);
      if (!acc) throw new AdminError(404, "no such account");
      if ("trialReels" in b) {
        // the owner's choice wins over Instagram's follower minimum
        if (!platform(acc.platform)?.features.trial) throw new AdminError(409, "this account has no Trial Reels");
        await setAccountSettings(c.env.DB, id, { trialReels: !!b.trialReels }, nowS());
      }
      if ("captionRules" in b) {
        const captionRules = mergeCaptionRules(acc, parseCaptionRules(b.captionRules));
        await setAccountSettings(c.env.DB, id, { captionRules }, nowS());
      }
      if ("followUp" in b)
        await setAccountSettings(c.env.DB, id, { followUp: parseFollowUp(acc, b.followUp, accounts) }, nowS());
      if ("youtube" in b) await setAccountSettings(c.env.DB, id, { youtube: mergeYoutube(acc, b.youtube) }, nowS());
      if ("name" in b)
        await c.env.DB.prepare("UPDATE accounts SET display_name = ?1, updated_at = ?2 WHERE id = ?3")
          .bind(
            String(b.name ?? "")
              .trim()
              .slice(0, 80) || null,
            nowS(),
            id,
          )
          .run();
      if ("status" in b) {
        if (b.status !== "active" && b.status !== "disabled") throw new AdminError(400, "status: active or disabled");
        await c.env.DB.prepare("UPDATE accounts SET status = ?1, updated_at = ?2 WHERE id = ?3")
          .bind(b.status, nowS(), id)
          .run();
      }
      await audit(c, "account_update", id, b);
      return { id, updated: true };
    }),
  );
  // Removing an account: only a disabled one with nothing left to publish (its published history keeps its name). Its
  // connection goes with it, and Bongsu's access, unless another account uses it.
  app.post(
    "/admin-api/accounts/:id/remove",
    wrap(async (c) => {
      fresh(c);
      const id = c.req.param("id") ?? "";
      const acc = (await listAccounts(c.env.DB, { workspaceId: ws(c), all: true })).find((a) => a.id === id);
      if (!acc) throw new AdminError(404, "no such account");
      if (acc.status === "active") throw new AdminError(409, "disable it first");
      const left = await c.env.DB.prepare(
        `SELECT (SELECT COUNT(*) FROM plan_items p WHERE p.account = ?1 AND p.workspace_id = ?2
                   AND NOT EXISTS (SELECT 1 FROM posted x WHERE x.workspace_id = p.workspace_id AND x.item_key = p.item_key))
              + (SELECT COUNT(*) FROM drafts d WHERE d.account = ?1 AND d.workspace_id = ?2 AND d.status = 'draft') AS n`,
      )
        .bind(id, ws(c))
        .first<{ n: number }>();
      if (left?.n)
        throw new AdminError(409, `it still has ${left.n} item(s) or draft(s) to publish: remove or move them first`);
      await c.env.DB.prepare("DELETE FROM accounts WHERE id = ?1 AND workspace_id = ?2").bind(id, ws(c)).run();
      await c.env.DB.prepare("DELETE FROM snippets WHERE account = ?1 AND workspace_id = ?2").bind(id, ws(c)).run();
      const conn =
        acc.connection && !(await connectionAccounts(c.env.DB, acc.connection.id)) ? acc.connection.id : null;
      const gone = conn ? await removeConnection(c.env, fetcher, conn, ws(c)) : null;
      await audit(c, "account_remove", id, {
        handle: acc.handle,
        platform: acc.platform,
        ...(gone ? { connection: conn, revoked: gone.revoked } : {}),
      });
      return { id, removed: true, connectionRemoved: !!gone, revoked: !!gone?.revoked };
    }),
  );
  // ---- the Content list: the workspace's items by filter, each a link to the item in the creator app (read-only)
  app.get(
    "/admin-api/content",
    wrap(async (c) => {
      const workspaceId = ws(c);
      const userId = c.get("session").userId;
      const show = c.req.query("show") || "next";
      const account = c.req.query("account") || undefined;
      const plat = c.req.query("platform") || undefined;
      if (show !== "drafts" && !(CONTENT_SHOWS as readonly string[]).includes(show))
        throw new AdminError(400, `show must be one of ${[...CONTENT_SHOWS, "drafts"].join(", ")}`);
      if (account !== undefined && !FILTER.test(account)) throw new AdminError(400, "bad account");
      if (plat !== undefined && !platform(plat)) throw new AdminError(400, "bad platform");
      const timezone = await callerZone(c.env.DB, workspaceId, userId);
      if (show === "drafts") {
        const platformOf = new Map(
          (await listAccounts(c.env.DB, { workspaceId, all: true })).map((a) => [a.id, a.platform]),
        );
        const caller = { id: `user:${userId}`, name: "", scopes: [], workspaceId, userId };
        const { drafts } = await listDrafts({ env: c.env, fetch: fetcher, now: new Date(), caller, tz: timezone });
        const rows = drafts
          .filter((d) => (!account || d.account === account) && (!plat || platformOf.get(d.account) === plat))
          .map((d) => {
            const p = d.payload as Record<string, unknown>;
            const pl = platformOf.get(d.account) ?? "unknown";
            // a YouTube draft may keep its title only in its texts; "" and a leading newline mustn't make an empty link
            const title = [d.texts?.title, p.title, p.caption, p.comment, p.note]
              .map((t) => (typeof t === "string" ? (t.split("\n").find((l) => l.trim()) ?? "").trim() : ""))
              .find(Boolean);
            return {
              key: d.id,
              account: d.account,
              platform: pl,
              label: formatLabel(platform(pl), DRAFT_FORMAT[d.kind]),
              title: (title ?? "Untitled draft").slice(0, 80),
              due: null,
              due_at: null,
              status: "draft",
              href: withWorkspace("/#/drafts", workspaceId),
            };
          });
        // listDrafts answers its 100 newest in one go: nothing to page
        return { timezone, rows, next: null };
      }
      try {
        const r = await contentList(c.env.DB, workspaceId, nowS(), {
          show: show as ContentShow,
          account,
          platform: plat,
          cursor: c.req.query("cursor") || undefined,
        });
        return {
          timezone,
          rows: r.rows.map((x) => ({
            key: x.key,
            account: x.account,
            platform: x.platform ?? "unknown",
            label: formatLabel(platform(x.platform ?? ""), x.format as Format | null),
            title: x.title || (x.name.split("/").pop() ?? x.name),
            due: x.at === null ? null : zoneStamp(x.at, timezone),
            due_at: x.at === null ? null : utcIso(x.at),
            status: x.status,
            href: withWorkspace(`/#/item/${encodeURIComponent(x.key)}`, workspaceId),
          })),
          next: r.next,
        };
      } catch (e) {
        if (e instanceof ContentCursorError) throw new AdminError(400, e.message);
        throw e;
      }
    }),
  );
  // ---- YouTube videos: each channel's uploads (?older=<account> reads 100 older ones of that channel first), and
  // moving a scheduled one's release date
  app.get(
    "/admin-api/videos",
    wrap(async (c) => {
      const tz = await callerZone(c.env.DB, ws(c), c.get("session").userId);
      const refresh = c.req.query("refresh") === "1";
      const warnings: string[] = [];
      const channels = [];
      for (const ch of await youtubeAccounts(c.env.DB, ws(c))) {
        const name = ch.displayName ?? ch.handle;
        try {
          let uploads = await channelUploads(c.env, fetcher, ch, refresh);
          if (c.req.query("older") === ch.id) {
            try {
              uploads = (await extendUploads(c.env, fetcher, ch, { pages: 2, calls: 24 })).items;
            } catch (e) {
              warnings.push(`YouTube ${name}: older videos weren't read: ${(e as Error).message}`);
            }
          }
          const videos = uploads.map((u) => {
            const at = u.when ? Math.floor(Date.parse(u.when) / 1000) : null;
            return {
              id: u.id,
              title: u.title,
              short: u.short,
              // the calendar's mapping: a private video with a release time is the scheduled one
              status: u.privacy === "public" ? "public" : u.privacy === "private" && u.when ? "scheduled" : u.privacy,
              when: at === null ? null : zoneStamp(at, tz),
              when_at: at === null ? null : utcIso(at),
              url: `https://youtu.be/${u.id}`,
            };
          });
          videos.sort((a, b) => (b.when_at ?? "").localeCompare(a.when_at ?? ""));
          const { older, missing } = await uploadsState(c.env, ch);
          if (missing) warnings.push(`YouTube ${name}: ${missingNote(missing)}`);
          channels.push({ id: ch.id, name, videos, older });
        } catch (e) {
          channels.push({ id: ch.id, name, videos: [], older: false });
          warnings.push(`YouTube ${name}: ${(e as Error).message}`);
        }
      }
      return { channels, warnings };
    }),
  );
  app.post(
    "/admin-api/videos/:id/release",
    wrap(async (c) => {
      fresh(c);
      const b = await body(c);
      const userId = c.get("session").userId;
      const tz = await callerZone(c.env.DB, ws(c), userId);
      let at: number | null | undefined;
      try {
        at = dueFrom({ date: b.date, time: b.time }, "video", tz);
      } catch (e) {
        if (e instanceof WhenError) throw new AdminError(400, e.message);
        throw e;
      }
      if (typeof at !== "number") throw new AdminError(400, "give a date and time");
      try {
        return await moveRelease(c.env, fetcher, {
          workspaceId: ws(c),
          videoId: c.req.param("id") ?? "",
          at,
          nowS: nowS(),
          tz,
          actor: { kind: "owner", userId },
        });
      } catch (e) {
        if (e instanceof ReleaseError) throw new AdminError(releaseStatus(e) as 400 | 404 | 409, e.message);
        throw e;
      }
    }),
  );
  app.get(
    "/admin-api/connections",
    wrap(async (c) => {
      const r = await c.env.DB.prepare(
        `SELECT id, provider, label, status, expires_at, last_error, last_checked_at FROM connections
         WHERE workspace_id = ?1 ORDER BY provider, id`,
      )
        .bind(ws(c))
        .all<{ id: string }>();
      // the accounts each one reaches (grouped here: no database-specific aggregate)
      const accounts = await listAccounts(c.env.DB, { workspaceId: ws(c), all: true });
      return {
        connections: r.results.map((x) => ({
          ...x,
          accounts: accounts.filter((a) => a.connection?.id === x.id).map((a) => a.id),
        })),
        kinds: connectSpecs().map((k) => ({ ...k, canPaste: !!providerRegistration(k.provider)?.paste })),
        // the OAuth apps already set: their providers' Connect buttons work
        appsReady: [...(await readyAppIds(c.env.DB, ws(c)))],
      };
    }),
  );

  // ---- workspaces (instance admins: AREAS)
  /** A workspace's name from a request, or a 400. */
  const nameOf = (v: unknown) => {
    const name = workspaceName(v);
    if (!name) throw new AdminError(400, `name the workspace (at most ${NAME_MAX} characters)`);
    return name;
  };
  // A new workspace and its one admin, chosen by the instance admin: "me" (who then works in it), an account already on
  // the instance (by its email: it becomes the admin right away), or a new person's email, who gets an invite.
  app.post(
    "/admin-api/workspaces",
    wrap(async (c) => {
      fresh(c);
      const b = await body(c);
      const name = nameOf(b.name);
      const timezone = String(b.timezone ?? "");
      if (!isTimeZone(timezone)) throw new AdminError(400, "unknown time zone");
      // its first admin: "me", or someone invited by email
      const admin = String(b.admin ?? "")
        .trim()
        .toLowerCase();
      if (admin !== "me" && !EMAIL.test(admin)) throw new AdminError(400, 'the first admin: "me" or an email');
      const me = c.get("session").userId;
      // optional: the folder of the media store its files live in (else the workspace's id)
      const folder = typeof b.folder === "string" && b.folder.trim() ? b.folder : undefined;
      const user =
        admin === "me"
          ? me
          : (await c.env.DB.prepare("SELECT id FROM users WHERE email = ?1").bind(admin).first<{ id: string }>())?.id;
      const id = await createWorkspace(c.env.DB, { name, timezone, createdBy: me, mediaFolder: folder }, nowS());
      // its folder in the instance's stores, so files can be dropped in right away (best effort: made on first use)
      await makeWorkspaceFolders(c.env, fetcher, id);
      const invite = user
        ? null
        : await createInvite(c.env, fetcher, { workspaceId: id, email: admin, role: "admin", invitedBy: me }, nowS());
      if (user) await addMember(c.env.DB, id, user, "admin", nowS());
      // its admin being "me", the creator works in it from the next request on; one made for someone else waits on the
      // Workspaces page (spec section 0.4), where "open" goes into it
      if (user === me) await setSessionWorkspace(c.env.DB, c.get("token"), id);
      // the instance's row: the request may have no workspace, and the new one isn't where it was made
      // its admin by id: "me", the account made admin, or the invite (#142: no email in the audit)
      const adminRef = user === me ? "me" : user ? `user:${user}` : `invite:${invite?.id}`;
      await audit(c, "workspace_create", id, { name, timezone, admin: adminRef }, me, null);
      if (invite)
        await audit(c, "invite_create", `invite:${invite.id}`, { role: "admin", mailed: invite.mailed }, me, id);
      else if (user !== me) await audit(c, "member_role", `user:${user}`, { role: "admin" }, me, id);
      return invite
        ? { id, invite: { url: invite.url, mailed: invite.mailed } }
        : user === me
          ? { id }
          : { id, admin: user };
    }),
  );
  app.get(
    "/admin-api/workspaces",
    wrap(async (c) => {
      const r = await c.env.DB.prepare(
        `SELECT w.id, w.name, w.created_at, w.archived_at,
           (SELECT COUNT(*) FROM memberships m JOIN users u ON u.id = m.user_id
             WHERE m.workspace_id = w.id AND u.instance_admin = 0) AS members,
           (SELECT COUNT(*) FROM accounts a WHERE a.workspace_id = w.id) AS accounts
         FROM workspaces w ORDER BY w.name, w.id`,
      ).all<{
        id: string;
        name: string;
        created_at: number;
        archived_at: number | null;
        members: number;
        accounts: number;
      }>();
      return {
        workspaces: r.results.map((w) => ({
          id: w.id,
          name: w.name,
          // a count is a BIGINT on Postgres: a number here
          members: Number(w.members),
          accounts: Number(w.accounts),
          createdAt: w.created_at,
          archivedAt: w.archived_at,
        })),
      };
    }),
  );
  // Renaming, like the Settings page's name: a setting, so no fresh passkey check.
  app.post(
    "/admin-api/workspaces/:id",
    wrap(async (c) => {
      const id = c.req.param("id") ?? "";
      const name = nameOf((await body(c)).name);
      if (!(await renameWorkspace(c.env.DB, id, name))) throw new AdminError(404, "no such workspace");
      // in the workspace's own audit, where its admins see who renamed it
      await audit(c, "workspace_rename", id, { name }, undefined, id);
      return { id, name };
    }),
  );
  // Another admin for a workspace: an invite, its link to copy (and emailed when a mailer is set).
  app.post(
    "/admin-api/workspaces/:id/admins",
    wrap(async (c) => {
      fresh(c);
      const id = c.req.param("id") ?? "";
      const email = String((await body(c)).email ?? "")
        .trim()
        .toLowerCase();
      if (!EMAIL.test(email)) throw new AdminError(400, "enter an email address");
      const w = await c.env.DB.prepare("SELECT archived_at FROM workspaces WHERE id = ?1")
        .bind(id)
        .first<{ archived_at: number | null }>();
      if (!w) throw new AdminError(404, "no such workspace");
      if (w.archived_at !== null) throw new AdminError(409, "restore the workspace first");
      const member = await c.env.DB.prepare(
        "SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ?1 AND u.email = ?2",
      )
        .bind(id, email)
        .first();
      if (member) throw new AdminError(409, "they're already a member: open the workspace and change their role");
      const r = await createInvite(
        c.env,
        fetcher,
        { workspaceId: id, email, role: "admin", invitedBy: c.get("session").userId },
        nowS(),
      );
      await audit(c, "invite_create", `invite:${r.id}`, { role: "admin", mailed: r.mailed }, undefined, id);
      return { url: r.url };
    }),
  );
  app.post(
    "/admin-api/workspaces/:id/archive",
    wrap(async (c) => {
      fresh(c);
      const id = c.req.param("id") ?? "";
      if (!(await archiveWorkspace(c.env.DB, id, nowS())))
        throw new AdminError(409, "no such workspace, or it's archived already");
      await audit(c, "workspace_archive", id, {}, undefined, id);
      return { archived: true };
    }),
  );
  app.post(
    "/admin-api/workspaces/:id/restore",
    wrap(async (c) => {
      fresh(c);
      const id = c.req.param("id") ?? "";
      if (!(await restoreWorkspace(c.env.DB, id))) throw new AdminError(409, "no such workspace, or it isn't archived");
      await audit(c, "workspace_restore", id, {}, undefined, id);
      return { restored: true };
    }),
  );
  // One workspace for its detail page (#140): a deliberate read across workspaces, so instance admins only (AREAS:
  // workspaces). Its people and pending invites as its Members page lists them, and its connections and accounts,
  // read-only. Archived ones too: the page restores them.
  app.get(
    "/admin-api/workspaces/:id",
    wrap(async (c) => {
      const id = c.req.param("id") ?? "";
      const w = await c.env.DB.prepare("SELECT id, name, created_at, archived_at FROM workspaces WHERE id = ?1")
        .bind(id)
        .first<{ id: string; name: string; created_at: number; archived_at: number | null }>();
      if (!w) throw new AdminError(404, "no such workspace");
      const connections = await c.env.DB.prepare(
        "SELECT id, provider, label, status FROM connections WHERE workspace_id = ?1 ORDER BY provider, id",
      )
        .bind(id)
        .all<{ id: string; provider: string; label: string | null; status: string }>();
      const accounts = await listAccounts(c.env.DB, { workspaceId: id, all: true });
      return {
        workspace: {
          id: w.id,
          name: w.name,
          mediaFolder: (await workspaceSettings(c.env.DB, id)).mediaFolder,
          createdAt: w.created_at,
          archivedAt: w.archived_at,
        },
        ...(await peopleIn(c, id)),
        connections: connections.results,
        accounts: accounts.map((a) => ({
          id: a.id,
          platform: a.platform,
          handle: a.handle,
          status: a.status,
          connection: a.connection?.id ?? null,
        })),
      };
    }),
  );
  // a pending invite of any workspace, from its detail page: Copy link and Revoke, as on its Members page
  app.post(
    "/admin-api/workspaces/:id/invites/:invite/link",
    wrap((c) => inviteLink(c, c.req.param("id") ?? "", c.req.param("invite") ?? "")),
  );
  app.post(
    "/admin-api/workspaces/:id/invites/:invite/revoke",
    wrap((c) => revokeInvite(c, c.req.param("id") ?? "", c.req.param("invite") ?? "")),
  );
  /** Work in a workspace from the next request on (sessions.workspace_id; the switcher, core/workspaces.ts mayOpen);
   *  null when the caller can't open it. */
  const open = (c: C, id: string) =>
    openWorkspace(c.env.DB, c.get("token"), c.get("session").userId, id, nowS(), { notCreator: true });
  app.post(
    "/admin-api/session/workspace",
    wrap(async (c) => {
      const w = await open(c, String((await body(c)).id ?? ""));
      if (!w) throw new AdminError(403, "you can't open that workspace");
      return { ok: true, id: w.id };
    }),
  );
  // The Workspaces page's "open", from before the switcher: an alias of the switch above, with its own answers (404,
  // 409, `{ id }`). It stays until the next minor version.
  app.post(
    "/admin-api/workspaces/:id/open",
    wrap(async (c) => {
      const id = c.req.param("id") ?? "";
      const w = await c.env.DB.prepare("SELECT archived_at FROM workspaces WHERE id = ?1")
        .bind(id)
        .first<{ archived_at: number | null }>();
      if (!w) throw new AdminError(404, "no such workspace");
      if (w.archived_at !== null) throw new AdminError(409, "restore the workspace first");
      if (!(await open(c, id))) throw new AdminError(403, "you can't open that workspace");
      return { id };
    }),
  );
  // The instance's accounts: who a new workspace's admin can be, picked instead of typed.
  app.get(
    "/admin-api/users",
    wrap(async (c) => ({
      users: (
        await c.env.DB.prepare(
          // a deleted account (#143) is no one to pick
          "SELECT id, email, name, instance_admin FROM users WHERE deleted_at IS NULL ORDER BY COALESCE(name, email), email",
        ).all<{
          id: string;
          email: string;
          name: string | null;
          instance_admin: number;
        }>()
      ).results.map(({ instance_admin, ...u }) => ({ ...u, instanceAdmin: Number(instance_admin) === 1 })),
    })),
  );
  app.post(
    "/admin-api/instance-admins",
    wrap(async (c) => {
      fresh(c);
      const b = await body(c);
      const userId = String(b.userId ?? "");
      if (typeof b.on !== "boolean") throw new AdminError(400, "on: true or false");
      await setInstanceAdmin(c.env.DB, userId, b.on);
      await audit(c, b.on ? "instance_admin_add" : "instance_admin_remove", `user:${userId}`, {}, undefined, null);
      return { userId, instanceAdmin: b.on };
    }),
  );

  // ---- OAuth apps (bring your own) and connecting
  app.get(
    "/admin-api/oauth-apps",
    wrap(async (c) => ({
      apps: await oauthApps(c.env.DB, origin(c)),
      encryptionKeySet: !!c.env.ENCRYPTION_KEY,
    })),
  );
  app.post(
    "/admin-api/oauth-apps/:id",
    wrap(async (c) => {
      fresh(c);
      const b = await body(c);
      const id = c.req.param("id") ?? "";
      await saveOAuthApp(
        c.env,
        id,
        String(b.clientId ?? ""),
        String(b.clientSecret ?? ""),
        c.get("session").userId,
        nowS(),
      );
      await audit(c, "oauth_app_save", id, { clientId: String(b.clientId ?? "").trim() }, undefined, null);
      return { saved: true };
    }),
  );
  app.post(
    "/admin-api/oauth-apps/:id/remove",
    wrap(async (c) => {
      fresh(c);
      const id = c.req.param("id") ?? "";
      await removeOAuthApp(c.env.DB, id);
      await audit(c, "oauth_app_remove", id, {}, undefined, null);
      return { removed: true };
    }),
  );
  app.post(
    "/admin-api/connect/:provider/start",
    wrap(async (c) => {
      fresh(c);
      const b = await body(c);
      const flow = await startConnect(c.env, c.req.param("provider") ?? "", {
        userId: c.get("session").userId,
        workspaceId: ws(c),
        back: "dashboard",
        reconnect: typeof b.reconnect === "string" ? b.reconnect : null,
        nowS: nowS(),
      });
      c.header("Set-Cookie", oauthCookie(flow.browser, flow.cookiePath), { append: true });
      return { url: flow.url };
    }),
  );
  app.post(
    "/admin-api/connect/:provider/paste",
    wrap(async (c) => {
      fresh(c);
      const provider = c.req.param("provider") ?? "";
      const value = String((await body(c)).value ?? "");
      if (!value.trim()) throw new AdminError(400, "paste the token or the connection id");
      const r = await providerSays(() => pasteConnect(c.env, fetcher, provider, value, nowS(), ws(c)));
      await audit(c, "connect", r.connectionId, { provider, accounts: r.accounts.map((a) => a.id), pasted: true });
      return r;
    }),
  );
  // only a connection no account uses (one its accounts left for another): the rest go with their last account
  app.post(
    "/admin-api/connections/:id/remove",
    wrap(async (c) => {
      fresh(c);
      const id = c.req.param("id") ?? "";
      const r = await removeConnection(c.env, fetcher, id, ws(c));
      await audit(c, "connection_remove", id, r);
      return { removed: true, revoked: r.revoked };
    }),
  );

  // ---- media stores: where the media live (core/media/manage.ts). Secrets never go back to the browser. These are the
  // instance's stores; a workspace's own are set up in the app.
  const INSTANCE = { workspaceId: null };
  const storeKind = (c: C): StoreKind => {
    const k = c.req.param("kind") ?? "";
    if (!(STORE_KINDS as readonly string[]).includes(k)) throw new AdminError(404, `no store kind ${k}`);
    return k as StoreKind;
  };
  app.get(
    "/admin-api/media-stores",
    wrap(async (c) => ({
      stores: await Promise.all(
        (await storeRows(c.env.DB, INSTANCE)).map(async (r) => ({
          kind: r.kind,
          default: r.isDefault,
          settings: r.settings,
          hasCredentials: !!r.credentials,
          status: r.status,
          lastError: r.lastError,
          lastCheckedAt: r.lastCheckedAt ? utcIso(r.lastCheckedAt) : null,
          // what removing it would void
          waitingApprovals: await waitingApprovalsIn(c.env, r.id),
        })),
      ),
      offered: offeredKinds(),
      googleApp: !!(await c.env.DB.prepare("SELECT 1 FROM oauth_apps WHERE id = 'google'").first()),
      encryptionKeySet: !!c.env.ENCRYPTION_KEY,
    })),
  );
  /** The settings and credentials a form sends: S3's from its fields, the saved keys when both are left empty. */
  const storeInput = async (c: C, kind: StoreKind, b: Record<string, unknown>) => {
    if (kind === "s3")
      return {
        settings: { ...s3Settings(b) },
        credentials: s3Credentials(b) ?? (await savedCredentials(c.env, INSTANCE, "s3")),
      };
    if (kind === "local") return { settings: {}, credentials: null };
    throw new AdminError(400, "Google Drive is connected with its button, not a form");
  };
  app.post(
    "/admin-api/media-stores/:kind/test",
    wrap(async (c) => {
      const kind = storeKind(c);
      if (kind === "drive") {
        const creds = await savedCredentials(c.env, INSTANCE, "drive");
        if (!creds) throw new AdminError(400, "connect Google Drive first");
        return testStore(c.env, fetcher, "drive", await savedSettings(c.env, INSTANCE, "drive"), creds);
      }
      const { settings, credentials } = await storeInput(c, kind, await body(c));
      return testStore(c.env, fetcher, kind, settings, credentials);
    }),
  );
  app.post(
    "/admin-api/media-stores/:kind",
    wrap(async (c) => {
      fresh(c);
      const kind = storeKind(c);
      const { settings, credentials } = await storeInput(c, kind, await body(c));
      await saveStore(c.env, fetcher, INSTANCE, kind, settings, credentials, c.get("session").userId, nowS());
      await audit(c, "media_store_save", kind, kind === "s3" ? { ...settings } : {}, undefined, null);
      return { saved: true };
    }),
  );
  app.post(
    "/admin-api/media-stores/drive/start",
    wrap(async (c) => {
      fresh(c);
      const b = await body(c);
      const root = b.root === undefined ? undefined : rootInput(b.root);
      const flow = await startDriveConnect(c.env, c.get("session").userId, null, nowS(), root);
      c.header("Set-Cookie", oauthCookie(flow.browser, flow.cookiePath), { append: true });
      return { url: flow.url };
    }),
  );
  app.post(
    "/admin-api/media-stores/drive/root",
    wrap(async (c) => {
      fresh(c);
      const root = rootInput((await body(c)).root);
      const settings = await saveDriveRoot(c.env, fetcher, INSTANCE, root, c.get("session").userId, nowS());
      await audit(c, "media_store_save", "drive", { ...settings }, undefined, null);
      return { saved: true, settings };
    }),
  );
  app.post(
    "/admin-api/media-stores/:kind/default",
    wrap(async (c) => {
      const kind = storeKind(c);
      await setDefaultStore(c.env, INSTANCE, kind, nowS());
      await audit(c, "media_store_default", kind, {}, undefined, null);
      return { default: kind };
    }),
  );
  app.post(
    "/admin-api/media-stores/:kind/remove",
    wrap(async (c) => {
      fresh(c);
      const kind = storeKind(c);
      const voided = await waitingApprovalsIn(c.env, kind);
      await removeStore(c.env, INSTANCE, kind, nowS());
      await audit(c, "media_store_remove", kind, { voidedApprovals: voided }, undefined, null);
      return { removed: true, voidedApprovals: voided };
    }),
  );

  // ---- a workspace's own media folder, stores and OAuth apps (AREAS: settings, the workspace's admins and the instance
  // admins). Its own rows only: the instance's stores are listed, read-only, so the admin sees what it falls back to.
  const OWN_KINDS = STORE_KINDS.filter((k) => k !== "local");
  const ownKind = (c: C): StoreKind => {
    const k = c.req.param("kind") ?? "";
    if (!(OWN_KINDS as readonly string[]).includes(k)) throw new AdminError(404, `no store kind ${k}`);
    return k as StoreKind;
  };
  /** Whether the workspace has a Google app of its own (workspace_oauth_apps), not the instance's it falls back to. */
  const ownGoogleApp = async (db: Env["DB"], workspaceId: string) =>
    !!(await db
      .prepare("SELECT 1 FROM workspace_oauth_apps WHERE workspace_id = ?1 AND id = 'google'")
      .bind(workspaceId)
      .first());
  app.get(
    "/admin-api/settings/media",
    wrap(async (c) => {
      const w = ws(c);
      const rows = await storeRows(c.env.DB, { workspaceId: w });
      const effective = rows.find((r) => r.isDefault && r.workspaceId === w) ?? rows.find((r) => r.isDefault);
      return {
        folder: (await workspaceSettings(c.env.DB, w)).mediaFolder,
        stores: await Promise.all(
          rows.map(async (r) => ({
            id: r.id,
            kind: r.kind,
            own: r.workspaceId === w,
            // the one files go to when nothing names a store: its own, else the instance's
            default: r.id === effective?.id,
            status: r.status,
            lastError: r.lastError,
            lastCheckedAt: r.lastCheckedAt ? utcIso(r.lastCheckedAt) : null,
            // the instance's bucket, endpoint and prefix are the instance admins' to read
            settings: r.workspaceId === w ? r.settings : {},
            waitingApprovals: r.workspaceId === w ? await waitingApprovalsIn(c.env, r.id) : 0,
          })),
        ),
        offered: offeredKinds().filter((k) => k !== "local"),
        // a workspace's own Drive connects with its own Google app only (set once, on its OAuth apps tab)
        ownGoogleApp: await ownGoogleApp(c.env.DB, w),
        encryptionKeySet: !!c.env.ENCRYPTION_KEY,
      };
    }),
  );
  app.put(
    "/admin-api/settings/media/folder",
    wrap(async (c) => {
      // renamed in place where a store can, made new where it can't; never onto a name a store already has
      const r = await renameWorkspaceFolder(c.env, fetcher, ws(c), String((await body(c)).folder ?? ""), nowS());
      await audit(c, "media_folder", r.folder, { folder: r.folder, renamed: r.renamed, made: r.made });
      return r;
    }),
  );
  /** The settings and keys a workspace's bucket form sends (its saved keys when both are left empty). */
  const ownStoreInput = async (c: C, kind: StoreKind, b: Record<string, unknown>) => {
    if (kind !== "s3") throw new AdminError(400, "Google Drive is connected with its button, not a form");
    return {
      settings: { ...s3Settings(b, { workspaceId: ws(c) }) },
      credentials: s3Credentials(b) ?? (await savedCredentials(c.env, { workspaceId: ws(c) }, "s3")),
    };
  };
  app.post(
    "/admin-api/settings/media/stores/:kind/test",
    wrap(async (c) => {
      const kind = ownKind(c);
      const scope = { workspaceId: ws(c) };
      if (kind === "drive") {
        const creds = await savedCredentials(c.env, scope, "drive");
        if (!creds) throw new AdminError(400, "connect Google Drive first");
        return testStore(c.env, fetcher, "drive", await savedSettings(c.env, scope, "drive"), creds, scope);
      }
      // a workspace admin's endpoint, signed requests sent to it: confirmed with a passkey, as saving is
      fresh(c);
      const { settings, credentials } = await ownStoreInput(c, kind, await body(c));
      return testStore(c.env, fetcher, kind, settings, credentials, scope);
    }),
  );
  app.post(
    "/admin-api/settings/media/stores/drive/start",
    wrap(async (c) => {
      fresh(c);
      // the instance's Google app is for the instance's Drive: a workspace's own Drive needs its own app
      if (!(await ownGoogleApp(c.env.DB, ws(c))))
        throw new AdminError(400, "add this workspace's own Google app first (Settings → OAuth apps)");
      const b = await body(c);
      const root = b.root === undefined ? undefined : rootInput(b.root);
      const flow = await startDriveConnect(c.env, c.get("session").userId, ws(c), nowS(), root);
      c.header("Set-Cookie", oauthCookie(flow.browser, flow.cookiePath), { append: true });
      return { url: flow.url };
    }),
  );
  app.post(
    "/admin-api/settings/media/stores/drive/root",
    wrap(async (c) => {
      fresh(c);
      const root = rootInput((await body(c)).root);
      const scope = { workspaceId: ws(c) };
      const settings = await saveDriveRoot(c.env, fetcher, scope, root, c.get("session").userId, nowS());
      await audit(c, "workspace_store_set", "drive", { ...settings });
      return { saved: true, settings };
    }),
  );
  app.post(
    "/admin-api/settings/media/stores/:kind",
    wrap(async (c) => {
      fresh(c);
      const kind = ownKind(c);
      const { settings, credentials } = await ownStoreInput(c, kind, await body(c));
      await saveStore(
        c.env,
        fetcher,
        { workspaceId: ws(c) },
        kind,
        settings,
        credentials,
        c.get("session").userId,
        nowS(),
      );
      await audit(c, "workspace_store_set", kind, { ...settings });
      return { saved: true };
    }),
  );
  app.post(
    "/admin-api/settings/media/stores/:kind/default",
    wrap(async (c) => {
      const kind = ownKind(c);
      await setDefaultStore(c.env, { workspaceId: ws(c) }, kind, nowS());
      await audit(c, "workspace_store_set", kind, { default: true });
      return { default: kind };
    }),
  );
  app.post(
    "/admin-api/settings/media/default-instance",
    wrap(async (c) => {
      await useInstanceDefault(c.env, ws(c), nowS());
      await audit(c, "workspace_store_set", null, { default: "instance" });
      return { default: null };
    }),
  );
  app.post(
    "/admin-api/settings/media/stores/:kind/remove",
    wrap(async (c) => {
      fresh(c);
      const kind = ownKind(c);
      await removeStore(c.env, { workspaceId: ws(c) }, kind, nowS());
      await audit(c, "workspace_store_remove", kind, {});
      return { removed: true };
    }),
  );
  app.get(
    "/admin-api/settings/oauth-apps",
    wrap(async (c) => ({
      apps: await workspaceOAuthApps(c.env.DB, ws(c), origin(c)),
      encryptionKeySet: !!c.env.ENCRYPTION_KEY,
    })),
  );
  app.post(
    "/admin-api/settings/oauth-apps/:id",
    wrap(async (c) => {
      fresh(c);
      const b = await body(c);
      const id = c.req.param("id") ?? "";
      const clientId = String(b.clientId ?? "");
      await saveWorkspaceOAuthApp(
        c.env,
        ws(c),
        id,
        clientId,
        String(b.clientSecret ?? ""),
        c.get("session").userId,
        nowS(),
      );
      await audit(c, "workspace_oauth_app_set", id, { clientId: clientId.trim() });
      return { saved: true };
    }),
  );
  app.post(
    "/admin-api/settings/oauth-apps/:id/remove",
    wrap(async (c) => {
      fresh(c);
      const id = c.req.param("id") ?? "";
      await removeWorkspaceOAuthApp(c.env.DB, ws(c), id);
      await audit(c, "workspace_oauth_app_remove", id, {});
      return { removed: true };
    }),
  );

  // ---- the Scheduler page (instance admins: AREAS): when the runs fire, what they were limited by and what they used.
  // All of it is what the cron side recorded (core/schedules.ts `schedules`, core/budget.ts `run_last:<name>`,
  // core/tick.ts, core/inbox.ts), since the variables live on that Worker, not on this one (plan decision P1).
  const recorded = async <T>(c: C, key: string): Promise<T | null> => {
    const r = await c.env.DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(key).first<{ value: string }>();
    try {
      return r ? (JSON.parse(r.value) as T) : null;
    } catch {
      return null;
    }
  };
  app.get(
    "/admin-api/scheduler",
    wrap(async (c) => {
      const now = new Date();
      const recordedRuns = await recorded<Schedule[]>(c, "schedules");
      const lasts = await Promise.all(RUN_NAMES.map((n) => recorded<RunLast>(c, `run_last:${n}`)));
      // the limit set is what a run alone gets: a shared minute's runs each had a part of it
      const byLatest = lasts.filter((r) => r !== null).sort((a, b) => b.at - a.at);
      const latest = byLatest.find((r) => !r.shared) ?? byLatest[0];
      const ticks = (
        await Promise.all(
          ["instagram", "shorts"].map((p) => recorded<{ at: number; jobsPerTick: number }>(c, `tick_last:${p}`)),
        )
      ).filter((t) => t !== null);
      const tick = ticks.sort((a, b) => b.at - a.at)[0];
      const inbox = await recorded<{ at: number; limit: number }>(c, "inbox_last");
      return {
        runs: Array.isArray(recordedRuns) ? schedulerRuns(recordedRuns, now) : null,
        limits: {
          // the latest run's that had it whole (else the latest, marked shared): whether a valid limit was the default
          // or set can't be told from here (the runs don't record where it came from), so only a refused value is
          // flagged
          runSubrequests: latest
            ? { value: latest.limit, invalid: latest.invalid ?? null, shared: latest.shared === true }
            : null,
          jobsPerTick: tick ? { value: tick.jobsPerTick, at: utcIso(tick.at) } : null,
          inboxWorkspacesPerRun: inbox ? { value: inbox.limit, at: utcIso(inbox.at) } : null,
        },
        last: Object.fromEntries(
          RUN_NAMES.map((n, i) => {
            const r = lasts[i];
            return [n, r && { at: utcIso(r.at), used: r.used, limit: r.limit, stopped: r.stopped ?? [] }];
          }),
        ),
        schedulesOff: schedulesOff(c.env),
        variables: {
          runSubrequests: "RUN_SUBREQUESTS",
          jobsPerTick: "JOBS_PER_TICK",
          inboxWorkspacesPerRun: "INBOX_WORKSPACES_PER_RUN",
        },
      };
    }),
  );

  // ---- settings and audit
  app.get(
    "/admin-api/settings",
    wrap(async (c) => {
      const w = await workspaceSettings(c.env.DB, ws(c));
      // the topic's host only: whoever knows the whole URL can read the topic
      const topic = await workspaceNtfy(c.env, ws(c)).catch(() => null);
      const name = await c.env.DB.prepare("SELECT name FROM workspaces WHERE id = ?1")
        .bind(ws(c))
        .first<{ name: string }>();
      return {
        name: name?.name ?? "",
        iconUrl: iconUrl(origin(c), (await iconHashes(c.env.DB, [ws(c)])).get(ws(c))),
        timezone: w.timezone,
        digestHour: w.digestHour,
        dryRun: c.env.DRY_RUN !== "0",
        publicUrl: origin(c),
        ntfy: { set: !!topic, host: topic ? new URL(topic).host : null },
        encryptionKeySet: !!c.env.ENCRYPTION_KEY,
        server: serverVersion(c.env),
      };
    }),
  );
  app.post(
    "/admin-api/settings",
    wrap(async (c) => {
      const b = await body(c);
      const tz = b.timezone === undefined ? undefined : String(b.timezone);
      const hour = b.digestHour === undefined ? undefined : Number(b.digestHour);
      if (tz !== undefined && !isTimeZone(tz)) throw new AdminError(400, "unknown time zone");
      if (hour !== undefined && !(Number.isInteger(hour) && hour >= 0 && hour <= 23))
        throw new AdminError(400, "digest hour: 0 to 23");
      // the workspace's admins rename it here (the instance admins on the Workspaces page too); it keeps a name. No
      // fresh passkey check: a name is a setting saved beside the time zone, not a change to who can do what
      const name = b.name === undefined ? undefined : nameOf(b.name);
      await setWorkspaceSettings(c.env.DB, ws(c), { timezone: tz, digestHour: hour }, nowS());
      if (name !== undefined) await renameWorkspace(c.env.DB, ws(c), name);
      await audit(c, "settings", null, { name, timezone: tz, digestHour: hour });
      return { saved: true };
    }),
  );
  // The workspace's admins archive the one they work in (#138): it stops completely (nothing publishes, its keys and
  // tokens stop, its members can't open it), nothing is deleted, and only an instance admin restores it (Workspaces).
  // The session then works in the person's next workspace, or none, as after leaving (sessionWorkspace).
  app.post(
    "/admin-api/settings/archive",
    wrap(async (c) => {
      fresh(c);
      const id = ws(c);
      if (!(await archiveWorkspace(c.env.DB, id, nowS()))) throw new AdminError(409, "it's archived already");
      await audit(c, "workspace_archive", id, {}, undefined, id);
      return { archived: true };
    }),
  );
  // The workspace's icon: one PNG, the raw body (core/icon.ts checks it). Admins only, as the other settings.
  app.put(
    "/admin-api/settings/icon",
    wrap(async (c) => {
      // refused before the body is read when it says how big it is
      const declared = Number(c.req.header("content-length"));
      if (declared > ICON_MAX_BYTES) throw new AdminError(400, "the icon is over 200 KB");
      const bytes = new Uint8Array(await c.req.arrayBuffer());
      // refused before it is looked at; checkIcon says the same for a direct caller
      if (bytes.length > ICON_MAX_BYTES) throw new AdminError(400, "the icon is over 200 KB");
      try {
        const hash = await setIcon(c.env.DB, ws(c), bytes, nowS());
        await audit(c, "workspace_icon_set", null, { hash });
        return { iconUrl: iconUrl(origin(c), hash) };
      } catch (e) {
        if (e instanceof IconError) throw new AdminError(400, e.message);
        throw e;
      }
    }),
  );
  app.delete(
    "/admin-api/settings/icon",
    wrap(async (c) => {
      if (await removeIcon(c.env.DB, ws(c))) await audit(c, "workspace_icon_remove", null, {});
      return { iconUrl: null };
    }),
  );
  // The workspace's ntfy topic: its notifications are also posted there (core/ntfy.ts).
  app.post(
    "/admin-api/settings/ntfy",
    wrap(async (c) => {
      fresh(c);
      const url = (await body(c)).url;
      await setWorkspaceNtfy(c.env, ws(c), typeof url === "string" && url.trim() ? url : null, nowS());
      const host = typeof url === "string" && url.trim() ? new URL(url.trim()).host : null;
      await audit(c, host ? "ntfy_set" : "ntfy_remove", null, { host });
      return { set: !!host, host };
    }),
  );
  app.post(
    "/admin-api/settings/ntfy/test",
    wrap(async (c) => {
      const url = await workspaceNtfy(c.env, ws(c));
      if (!url) throw new AdminError(400, "set the workspace's ntfy topic first");
      const ok = await postNtfy(fetcher, url, {
        title: "Bongsu",
        text: "Notifications reach this topic.",
        click: `${origin(c)}/`,
        buttons: [],
      }).catch(() => false);
      if (!ok) throw new AdminError(400, "the topic didn't take the message: check its address");
      return { sent: true };
    }),
  );
  app.get(
    "/admin-api/audit",
    wrap(async (c) => {
      const before = Number(c.req.query("before") ?? 0) || null;
      // a workspace's own rows; the instance's (no workspace: new workspaces, media stores, OAuth apps, instance
      // admins, sign-ins outside any workspace) only to instance admins, on their own (?instance=1), and so is any
      // other workspace's (?workspace=<id>: the admin dashboard's Audit, which reads every workspace's log)
      const instance = c.req.query("instance") === "1";
      const other = c.req.query("workspace");
      if ((instance || other) && !c.get("instanceAdmin"))
        throw new AdminError(403, "only an instance admin can do this");
      if (other && !(await c.env.DB.prepare("SELECT 1 FROM workspaces WHERE id = ?1").bind(other).first()))
        throw new AdminError(404, "no such workspace");
      const workspace = instance ? null : (other ?? ws(c));
      // who: the person who acted, when a person did (their name, else their email; in a workspace's list, as that
      // workspace names them, below)
      const r = await c.env.DB.prepare(
        `SELECT a.id, a.at, a.actor, a.action, a.target, a.detail, a.user_id,
           CASE WHEN u.deleted_at IS NOT NULL THEN '${DELETED_USER}' ELSE COALESCE(u.name, u.email) END AS who,
           COALESCE(i.email, CASE WHEN t.deleted_at IS NOT NULL THEN '${DELETED_USER}' END, t.name, t.email) AS target_name
         FROM audit a LEFT JOIN users u ON u.id = a.user_id
         LEFT JOIN users t ON a.target = 'user:' || t.id
         LEFT JOIN invites i ON i.workspace_id = a.workspace_id AND a.target = 'invite:' || substr(i.token_hash, 1, 16)
         WHERE (CAST(?1 AS BIGINT) IS NULL OR a.id < ?1)
           AND (a.workspace_id = ?2 OR (CAST(?2 AS TEXT) IS NULL AND a.workspace_id IS NULL))
         ORDER BY a.id DESC LIMIT 50`,
      )
        .bind(before, workspace)
        .all<{
          id: number;
          at: number;
          actor: string;
          action: string;
          target: string | null;
          detail: string | null;
          user_id: string | null;
          who: string | null;
          /** a user: or invite: target, named from the live rows (the audit keeps ids, never emails: #142) */
          target_name: string | null;
        }>();
      // every row here is that workspace's (the query's filter), so it names them all
      if (workspace) {
        const names = await memberNames(
          c.env.DB,
          r.results.flatMap((x) => (x.user_id ? [x.user_id] : [])),
          workspace,
        );
        for (const x of r.results) if (x.user_id) x.who = names.get(x.user_id) ?? x.who;
      }
      return { entries: r.results };
    }),
  );

  return app;
}
