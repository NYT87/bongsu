// The owner's app API under /app-api . The app itself is static (packages/web, Workers
// assets) and talks only to these routes, same origin. Sign-in is a passkey (the first one registered with a
// one-time code made in the dashboard's Devices & passkeys); approving needs a fresh passkey assertion every time.
// `/share/:token` (preview a planned item, comment on it) is signed out and read-only: a link never approves.

import { findAccount, listAccounts } from "@bongsu/core/accounts";
import { auditDetail, noEmail } from "@bongsu/core/audit-safe";
import { calendar } from "@bongsu/core/calendar";
import { ReleaseError } from "@bongsu/core/clients/youtube";
import { replyToComment } from "@bongsu/core/comments";
import { ConnectError, readyAppIds, startConnect } from "@bongsu/core/connections";
import { LINK_TTL_S } from "@bongsu/core/constants";
import {
  dueFrom,
  getItem,
  getPosted,
  isPosted,
  itemOptions,
  trialFor,
  WhenError,
  waitingShorts,
} from "@bongsu/core/data";
import type { Db } from "@bongsu/core/db";
import type { Env } from "@bongsu/core/env";
import { sha256Hex } from "@bongsu/core/formats/approved";
import { shiftDate, utcIso, zoneDate, zoneStamp, zoneToUnix } from "@bongsu/core/formats/time";
import { withIconUrls } from "@bongsu/core/icon";
import { MemberError } from "@bongsu/core/invites";
import { mediaUrl } from "@bongsu/core/media";
import { defaultIds, mediaStores, storeRows } from "@bongsu/core/media/index";
import { isVideo, type MediaRef, type MediaStore } from "@bongsu/core/media/store";
import { notifier } from "@bongsu/core/notify";
import { effectivePrefs, isNoteGroup, setPref } from "@bongsu/core/notify-prefs";
import { platform, platforms } from "@bongsu/core/platforms/index";
import { trialModeOf } from "@bongsu/core/platforms/instagram";
import { describePlatform, OptionsError, validateOptions } from "@bongsu/core/platforms/types";
import { youtubeSettings } from "@bongsu/core/platforms/youtube";
import { connectSpecs } from "@bongsu/core/providers/index";
import { isPushEndpoint, sendPush } from "@bongsu/core/push";
import { moveRelease, releaseStatus } from "@bongsu/core/release";
import { nextRepeat, REPEAT_LEAD_S } from "@bongsu/core/repeats";
import { isRole, mayConnect } from "@bongsu/core/roles";
import {
  addShareComment,
  createShareLink,
  revokeShareLink,
  ShareError,
  shareComments,
  shareFor,
  shareLinks,
} from "@bongsu/core/share";
import { deleteSnippet, listSnippets, saveSnippet, snippetProblem } from "@bongsu/core/snippets";
import { previewComment } from "@bongsu/core/texts/notifications";
import { mayBeLive } from "@bongsu/core/tick";
import { uploadProgress } from "@bongsu/core/upload-progress";
import { stored } from "@bongsu/core/uploads";
import {
  callerZone,
  checkName,
  FALLBACK_ZONE,
  localPart,
  memberName,
  memberNamesIn,
  NameError,
  sessionWorkspace,
  setDisplayName,
  setUserName,
  setUserTheme,
  setUserZone,
  type Theme,
  themeOf,
  workspaceRef,
  workspaceSettings,
  workspacesOf,
  workspaceZone,
} from "@bongsu/core/workspaces";
import { type Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { type Caller, type Scope, scopesOf } from "../agent/auth";
import * as ops from "../agent/ops";
import { serverVersion } from "../version";
import { resolveItem, type Snapshot, sameSnapshot, snapshot, writeApproval } from "./approve";
import { AcceptError, APP_ROLES, inviteOptions, invitePreview, inviteVerify } from "./invite";
import { editTexts, ScheduleError, scheduleDraft } from "./schedule";
import {
  createSession,
  endSession,
  leaveWorkspace,
  oauthCookie,
  openWorkspace,
  readCookie,
  type Session,
  sessionCookie,
  setSessionWorkspace,
  validSession,
} from "./session";
import { draftFromUploads, startUpload, UploadError } from "./uploads";
import {
  authenticationOptions,
  realVerifiers,
  registrationOptions,
  type Verifiers,
  verifyAuthentication,
  verifyRegistration,
} from "./webauthn";

type Vars = {
  Bindings: Env;
  Variables: {
    caller: Caller;
    connects: boolean;
    needs: { scope: Scope | null };
    session: Session;
    /** Tagged by the router (below): a route a signed-in person in no workspace still reaches. */
    noWorkspace: true;
  };
};
type C = Context<Vars>;
// The app works as the signed-in user, in their session's workspace (core/workspaces.ts sessionWorkspace), with their
// role's rights there (agent/auth.ts ROLE_SCOPES; an instance admin's are an admin's): approving and resuming need
// "approve" / "resume", pausing "pause", changing the plan "plan". The signed-out routes (who am I, setup, login) act
// for no one and in no workspace.
/** The scope each change needs, by route pattern; a POST not listed needs "plan" unless it's the person's own (session,
 *  device, zone). The router tags each request with its pattern's (below), never a second look at the URL: Hono
 *  matches the decoded path, so a regex on the raw one would miss `/app-api/%61pprove/options`. */
const needsFor = (P: string): [string, Scope | null][] => [
  [`${P}/approve/*`, "approve"],
  [`${P}/resume/*`, "resume"],
  [`${P}/pause`, "pause"],
  [`${P}/youtube/release/*`, "reschedule"],
  // connecting accounts needs the role itself (an admin's or a creator's: core/roles.ts mayConnect), not a scope
  [`${P}/connect/*`, null],
  [`${P}/logout`, null],
  [`${P}/me/timezone`, null],
  // a person's own name, and the one their workspace shows
  [`${P}/me/name`, null],
  [`${P}/me/display-name`, null],
  [`${P}/me/theme`, null],
  // switching workspaces is the person's own; where they may go is mayOpen's (session.ts openWorkspace)
  [`${P}/session/*`, null],
  [`${P}/push/*`, null],
  // a person's own notification settings
  [`${P}/notify-prefs`, null],
  [`${P}/client-error`, null],
  [`${P}/comments/seen`, null],
];
const nowS = () => Math.floor(Date.now() / 1000);

export function appRoutes(fetcher: typeof fetch, verifiers: Verifiers = realVerifiers) {
  const app = new Hono<Vars>();
  const P = "/app-api";
  const NEEDS = needsFor(P);
  /** The channel a change or an approval is recorded through: a passkey in the app. */
  const BY = "owner@app";
  /** The signed-in caller, set by the session check below; a request without one is refused, never defaulted. */
  const me = (c: C): Caller => {
    const caller = c.get("caller");
    if (!caller) throw new HTTPException(401, { res: Response.json({ error: "sign in" }, { status: 401 }) });
    return caller;
  };
  /** The signed-in user's id: every app caller is one (callerFor). */
  const userOf = (c: C): string => {
    const u = me(c).userId;
    if (!u) throw new HTTPException(401, { res: Response.json({ error: "sign in" }, { status: 401 }) });
    return u;
  };
  const callerFor = async (c: C, s: Session): Promise<Caller | null> => {
    const where = await sessionWorkspace(c.env.DB, s);
    if (!where) return null;
    const scopes = scopesOf(where.role, where.instanceAdmin);
    c.set("connects", mayConnect(where.role));
    return { id: s.userId, name: `${s.userId} (app)`, scopes, workspaceId: where.workspaceId, userId: s.userId };
  };
  const origin = (c: C) => c.env.PUBLIC_URL.replace(/\/$/, "");
  const body = async (c: C) => {
    try {
      return (await c.req.json()) as Record<string, unknown>;
    } catch {
      return {};
    }
  };
  const opctx = (c: C): ops.OpCtx => ({ env: c.env, fetch: fetcher, now: new Date(), caller: me(c) });
  /** The signed-in user's time zone (their own, else the workspace's): what the app shows and takes times in. */
  const zone = (c: C) => callerZone(c.env.DB, me(c).workspaceId, me(c).userId);
  /** An audit row of the caller's (`user:<id>`, as the dashboard writes it), in their workspace; a signed-out route's
   *  (a new passkey) names its user and, without a workspace, is the instance's. */
  const audit = (c: C, action: string, target: string | null, detail: unknown, userId?: string) => {
    const who = userId ?? c.get("caller")?.userId ?? null;
    return c.env.DB.prepare(
      "INSERT INTO audit (at, actor, action, target, detail, user_id, workspace_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )
      .bind(
        nowS(),
        `user:${who ?? "?"}`,
        action,
        noEmail(target),
        auditDetail(detail),
        who,
        c.get("caller")?.workspaceId ?? null,
      )
      .run();
  };
  /** Sets (or, with null, removes) one of an item's platform options; returns the item, or null when it isn't one of
   *  the workspace's. The options are read and written whole (no database-specific JSON functions). */
  const setOption = async (c: C, key: string, name: string, value: unknown) => {
    const i = await getItem(c.env.DB, key, me(c).workspaceId);
    if (!i) return null;
    const options = itemOptions(i);
    if (value === null) delete options[name];
    else options[name] = value;
    await c.env.DB.prepare(
      "UPDATE plan_items SET options = ?1, updated_at = ?2, updated_by = ?5 WHERE item_key = ?3 AND workspace_id = ?4",
    )
      .bind(JSON.stringify(options), nowS(), key, me(c).workspaceId, BY)
      .run();
    return { ...i, options: JSON.stringify(options) };
  };
  /** A short-lived link to show a file in the app (the same kind Instagram gets). */
  const preview = (c: C, store: MediaStore, m: { id: string; mime: string }) =>
    mediaUrl(store, {
      base: origin(c),
      secret: c.env.MEDIA_SIGNING_KEY,
      id: m.id,
      video: isVideo(m),
      nowS: nowS(),
      ttlS: LINK_TTL_S,
    });
  const signIn = async (c: C, userId: string) => {
    c.header("Set-Cookie", sessionCookie(await createSession(c.env.DB, nowS(), { userId })));
    return c.json({ signedIn: true });
  };

  // ---- public: who am I, setup, login
  // The platforms the app shows: names, what each calls its formats, features and options (no secrets, no accounts).
  app.get(`${P}/platforms`, (c) =>
    c.json({ platforms: platforms().map(describePlatform), connections: connectSpecs() }),
  );
  app.get(`${P}/me`, async (c) => {
    const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM passkeys").first<{ n: number }>();
    const s = await validSession(c.env.DB, readCookie(c.req.header("Cookie"), "pwa"), nowS(), "pwa");
    const caller = s && (await callerFor(c, s));
    if (caller) c.set("caller", caller);
    // active accounts of the caller's workspace: none means the app points at the dashboard's setup
    const accounts = caller
      ? await c.env.DB.prepare("SELECT COUNT(*) AS n FROM accounts WHERE workspace_id = ?1 AND status = 'active'")
          .bind(caller.workspaceId)
          .first<{ n: number }>()
      : null;
    return c.json({
      signedIn: !!s,
      // the role's scopes (ROLE_SCOPES): the app shows an action only to someone who can take it
      scopes: caller?.scopes ?? [],
      // an admin or a creator there (core/roles.ts mayConnect): Settings offers Connect Instagram and YouTube
      connects: !!caller && !!c.get("connects"),
      setupNeeded: (n?.n ?? 0) === 0,
      // signed in, but a member of no workspace (yet, or any more): the app says to ask for one
      noWorkspace: !!s && !caller,
      accounts: accounts?.n ?? 0,
      vapidPublicKey: c.env.VAPID_PUBLIC_KEY,
      dryRun: c.env.DRY_RUN !== "0",
      // Settings shows it beside the app's own version; signed-in people only
      server: s ? serverVersion(c.env) : null,
      // the user's own zone, else their workspace's; UTC without one (never another workspace's)
      timezone: s ? await callerZone(c.env.DB, caller?.workspaceId ?? null, s.userId) : FALLBACK_ZONE,
      workspaceTimezone: caller ? await workspaceZone(c.env.DB, caller.workspaceId) : FALLBACK_ZONE,
      // the text the app shows (packages/web/src/i18n.ts): the workspace's, English for someone not signed in
      locale: caller ? (await workspaceSettings(c.env.DB, caller.workspaceId)).locale : "en",
      // where the session works, and the picker's list (creators included: the app is theirs)
      ...(await withIconUrls(
        c.env.DB,
        origin(c),
        caller ? await workspaceOf(c.env.DB, caller.workspaceId) : null,
        s ? await withShownAs(c.env.DB, s.userId, await workspacesOf(c.env.DB, s.userId)) : [],
      )),
      // the signed-in person's names: their own, the one this workspace shows, and what it shows now (core/workspaces.ts)
      you: s ? await youOf(c.env.DB, s.userId, caller?.workspaceId ?? null) : null,
    });
  });

  /** A name from a request, or a 400. */
  const nameOf = (v: unknown) => {
    try {
      return checkName(v);
    } catch (e) {
      if (e instanceof NameError) throw new ops.ApiError(400, e.message);
      throw e;
    }
  };

  // The code is checked here but only used up once a passkey is actually created (a failed attempt keeps it).
  app.post(`${P}/setup/options`, async (c) => {
    const code = String((await body(c)).code ?? "")
      .trim()
      .toUpperCase();
    const codeHash = await sha256Hex(code);
    const valid = await c.env.DB.prepare(
      "SELECT s.user_id, u.email, u.name FROM setup_codes s JOIN users u ON u.id = s.user_id WHERE s.code_hash = ?1 AND s.used_at IS NULL AND s.expires_at >= ?2",
    )
      .bind(codeHash, nowS())
      .first<{ user_id: string; email: string | null; name: string | null }>();
    if (!code || !valid)
      return c.json(
        { error: "invalid or expired setup code: make a new one in the dashboard (Devices & passkeys)" },
        403,
      );
    // the passkey belongs to the user who made the code
    return c.json(
      await registrationOptions(
        c.env,
        c.env.RP_ID,
        nowS(),
        { codeHash, userId: valid.user_id },
        { id: valid.user_id, email: valid.email, name: valid.name },
      ),
    );
  });

  app.post(`${P}/setup/verify`, async (c) => {
    const b = await body(c);
    // the code's user, whom the challenge names: a code always belongs to someone (made in the dashboard)
    let userId: string | null = null;
    const useCode = async (data: unknown) => {
      userId = (data as { userId?: string } | null)?.userId ?? null;
      if (!userId) return false;
      return !!(await c.env.DB.prepare(
        "UPDATE setup_codes SET used_at = ?1 WHERE code_hash = ?2 AND used_at IS NULL AND expires_at >= ?1 RETURNING code_hash",
      )
        .bind(nowS(), (data as { codeHash?: string } | null)?.codeHash ?? "")
        .first());
    };
    const ok = await verifyRegistration(
      c.env,
      verifiers,
      c.env.RP_ID,
      origin(c),
      String(b.challengeId ?? ""),
      b.response,
      String(b.name ?? "device"),
      nowS(),
      useCode,
    );
    const user = userId as string | null; // set by useCode
    if (!ok || !user) return c.json({ error: "passkey registration failed" }, 400);
    // logged in the workspace the new device's user works in (the instance's log when they have none yet)
    const caller = await callerFor(c, { userId: user, app: "pwa", verifiedAt: nowS(), workspaceId: null });
    if (caller) c.set("caller", caller);
    await audit(c, "passkey_add", null, { name: b.name ?? "device", user }, user);
    return signIn(c, user);
  });

  app.post(`${P}/login/options`, async (c) => {
    const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM passkeys").first<{ n: number }>();
    if (!n?.n) return c.json({ error: "no passkey yet: set one up first" }, 409);
    return c.json(await authenticationOptions(c.env, c.env.RP_ID, "login", null, nowS()));
  });

  app.post(`${P}/login/verify`, async (c) => {
    const b = await body(c);
    const ok = await verifyAuthentication(
      c.env,
      verifiers,
      c.env.RP_ID,
      origin(c),
      String(b.challengeId ?? ""),
      "login",
      b.response as { id?: string },
      nowS(),
    );
    if (!ok) return c.json({ error: "sign-in failed" }, 401);
    return signIn(c, ok.userId);
  });

  app.post(`${P}/logout`, async (c) => {
    await endSession(c.env.DB, readCookie(c.req.header("Cookie"), "pwa"));
    c.header("Set-Cookie", sessionCookie("x", 0));
    return c.json({ signedIn: false });
  });

  // ---- accepting an invite (pwa/invite.ts), signed out: creators join here; an admin's or editor's invite is the
  // dashboard's, and here answers like any other unusable one
  const accepting = (fn: (c: C) => Promise<unknown>) => async (c: C) => {
    try {
      return c.json(await fn(c));
    } catch (e) {
      if (e instanceof AcceptError) return c.json(e.answer, e.status);
      throw e;
    }
  };
  app.get(
    `${P}/invite/:token`,
    accepting((c) => invitePreview(c.env, c.req.param("token") ?? "", nowS(), APP_ROLES)),
  );
  app.post(
    `${P}/invite/:token/options`,
    accepting(async (c) => inviteOptions(c.env, c.req.param("token") ?? "", (await body(c)).name, nowS(), APP_ROLES)),
  );
  app.post(
    `${P}/invite/:token/verify`,
    accepting(async (c) => {
      const j = await inviteVerify(
        c.env,
        verifiers,
        origin(c),
        c.req.param("token") ?? "",
        await body(c),
        nowS(),
        APP_ROLES,
      );
      // signed in, working in the workspace just joined
      const token = await createSession(c.env.DB, nowS(), { userId: j.userId });
      await setSessionWorkspace(c.env.DB, token, j.workspaceId);
      c.header("Set-Cookie", sessionCookie(token));
      const caller = await callerFor(c, {
        userId: j.userId,
        app: "pwa",
        verifiedAt: nowS(),
        workspaceId: j.workspaceId,
      });
      if (caller) c.set("caller", caller);
      await audit(c, "invite_accept", `user:${j.userId}`, { role: j.role, isNew: j.isNew }, j.userId);
      return { signedIn: true, role: j.role };
    }),
  );

  // Preview links: signed out and read-only. The workspace comes from the link's row, never from input; these routes
  // read the item and insert comments, and write no approval, job, plan item or setting, and set no cookie.
  const GONE = { error: "this preview link doesn't work any more" };
  const linkOf = (c: C) => shareFor(c.env.DB, c.env.MEDIA_SIGNING_KEY, c.req.param("token") ?? "", nowS());
  app.get(`${P}/share/:token`, async (c) => {
    const link = await linkOf(c);
    if (!link) return c.json(GONE, 404);
    const tz = await workspaceZone(c.env.DB, link.workspaceId);
    const r = await resolveItem(c.env, fetcher, link.key, tz, link.workspaceId);
    if (!r) return c.json(GONE, 404);
    const stores = await mediaStores(c.env, fetcher, link.workspaceId);
    const media = await Promise.all(
      r.media.map(async (m) => {
        const store = stores.for(m);
        return { url: store ? await preview(c, store, m) : null, mime: m.mime };
      }),
    );
    return c.json({
      title: r.title,
      label: r.label,
      platform: r.platform,
      account: r.account,
      format: r.format,
      due: r.due,
      due_at: r.dueAt === null ? null : utcIso(r.dueAt),
      zone: tz,
      caption: r.caption,
      comment: r.comment,
      comment2: r.comment2,
      alt: r.alt,
      youtube: r.youtube?.texts ?? null,
      media,
      comments: await shareComments(c.env.DB, link.workspaceId, link.key, link.id),
      expires: zoneStamp(link.expiresAt, tz),
    });
  });
  app.post(`${P}/share/:token/comments`, async (c) => {
    const link = await linkOf(c);
    if (!link) return c.json(GONE, 404);
    const b = (await body(c)) ?? {};
    try {
      const comment = await addShareComment(c.env.DB, link, { name: b.name as string, text: b.text as string }, nowS());
      // saved already: a failure to notify must not answer with an error and invite a duplicate
      try {
        const i = await getItem(c.env.DB, link.key, link.workspaceId);
        await notifier(c.env, fetcher, nowS()).send(previewComment(link.key, i?.title ?? link.key), link.workspaceId);
      } catch {}
      return c.json({ comment });
    } catch (e) {
      if (e instanceof ShareError) return c.json({ error: e.message }, e.status);
      throw e;
    }
  });

  // ---- everything else needs a session, and a workspace to work in, except for switching to one: someone whose
  // session works nowhere (an instance admin in none) picks one there, as the dashboard's `session` area allows.
  // Tagged by the router, before the check reads it.
  app.use(`${P}/session/*`, async (c, next) => {
    c.set("noWorkspace", true);
    await next();
  });
  app.use(`${P}/*`, async (c, next) => {
    const s = await validSession(c.env.DB, readCookie(c.req.header("Cookie"), "pwa"), nowS(), "pwa");
    if (!s) return c.json({ error: "sign in" }, 401);
    c.set("session", s);
    const caller = await callerFor(c, s);
    if (caller) c.set("caller", caller);
    else if (!c.get("noWorkspace"))
      return c.json({ error: "you're not a member of any workspace", noWorkspace: true }, 403);
    await next();
  });
  // ---- and a role that allows the change
  for (const [pattern, scope] of NEEDS)
    app.use(pattern, async (c, next) => {
      c.set("needs", { scope });
      await next();
    });
  app.use(`${P}/*`, async (c, next) => {
    if (c.req.method === "GET") return next();
    const needs = c.get("needs");
    const scope = needs ? needs.scope : "plan";
    if (scope && !me(c).scopes.includes(scope))
      return c.json({ error: `your role in this workspace can't do that (it needs "${scope}")` }, 403);
    await next();
  });

  const wrap = (fn: (c: C) => Promise<unknown>) => async (c: C) => {
    try {
      return c.json(await fn(c));
    } catch (e) {
      if (e instanceof ops.ApiError) return c.json({ error: e.message, ...(e.extra ?? {}) }, e.status as 400);
      throw e;
    }
  };
  const num = (v: string | undefined) => (v === undefined ? undefined : Number(v));
  app.get(
    `${P}/status`,
    wrap((c) => ops.status(opctx(c))),
  );
  app.get(
    `${P}/queue`,
    wrap((c) =>
      ops.queue(opctx(c), {
        days: num(c.req.query("days")),
        account: c.req.query("account"),
        channel: c.req.query("channel"),
        group: c.req.query("group"),
        from: c.req.query("from"),
      }),
    ),
  );
  // Shorts comments that wait for the owner. Titles come from the stored uploads: this loads with every screen, so it
  // doesn't ask YouTube.
  app.get(
    `${P}/shorts/waiting`,
    wrap(async (c) => {
      const rows = await waitingShorts(c.env.DB, me(c).workspaceId);
      const titles = new Map<string, string>();
      for (const channel of new Set(rows.map((r) => r.channel)))
        for (const u of (await stored(c.env, channel)).items) titles.set(u.id, u.title);
      return {
        comments: rows.map((r) => ({
          key: `comment:${r.video_id}`,
          account: r.channel,
          title: titles.get(r.video_id) ?? null,
          label: r.label,
        })),
      };
    }),
  );
  app.get(
    `${P}/queue/groups`,
    wrap((c) => ops.queueFacets(opctx(c), { days: num(c.req.query("days")) })),
  );
  app.get(
    `${P}/jobs`,
    wrap((c) => ops.jobs(opctx(c), { days: num(c.req.query("days")) })),
  );
  app.get(
    `${P}/notifications`,
    wrap((c) => ops.notifications(opctx(c), { limit: num(c.req.query("limit")) })),
  );
  // Drafts, with short-lived preview links for their media (inbox drops and uploads).
  app.get(
    `${P}/drafts`,
    wrap(async (c) => {
      const r = await ops.listDrafts(opctx(c), { status: c.req.query("status") });
      const stores = await mediaStores(c.env, fetcher, me(c).workspaceId);
      const publishing = (await listAccounts(c.env.DB, { workspaceId: me(c).workspaceId })).filter(
        (a) => platform(a.platform)?.formats.length,
      );
      return {
        // the accounts a draft can be scheduled to: every one that publishes (Instagram accounts, YouTube channels)
        accounts: publishing.map((a) => a.id),
        // each one's platform (the form shows a channel's own fields) and a channel's defaults for its settings
        accountInfo: Object.fromEntries(
          publishing.map((a) => [
            a.id,
            a.platform === "youtube"
              ? { platform: a.platform, youtube: youtubeSettings({}, a.settings) }
              : { platform: a.platform },
          ]),
        ),
        drafts: await Promise.all(
          r.drafts.map(async (d) => {
            const files = (d.payload as { files?: { store: string; id: string; name: string; mime: string }[] }).files;
            if (!Array.isArray(files)) return d;
            return {
              ...d,
              previews: await Promise.all(
                files.flatMap((f) => {
                  const store = stores.for(f);
                  return store ? [preview(c, store, f).then((url) => ({ name: f.name, mime: f.mime, url }))] : [];
                }),
              ),
            };
          }),
        ),
      };
    }),
  );

  // The calendar: ?month=YYYY-MM (the workspace's zone); &refresh=1 re-reads YouTube instead of the hour-old cache.
  app.get(`${P}/calendar`, async (c) => {
    const tz = await zone(c);
    const month = c.req.query("month") ?? zoneDate(new Date(), tz).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) return c.json({ error: "month must be YYYY-MM" }, 400);
    const [y, m] = month.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const ws = { id: me(c).workspaceId, tz };
    return c.json({
      month,
      ...(await calendar(c.env, fetcher, ws, `${month}-01`, `${month}-${String(last).padStart(2, "0")}`, {
        refresh: c.req.query("refresh") === "1",
        older: true,
      })),
    });
  });

  // The Stats tab: the accounts' followers and the last 7 days' posts, most viewed first.
  app.get(
    `${P}/stats`,
    wrap((c) => ops.statsOverview(opctx(c))),
  );
  // An account's page: followers over a period, views per day, what brought followers (#140 reuses the op).
  app.get(
    `${P}/stats/channel`,
    wrap((c) => ops.channelStats(opctx(c), { account: c.req.query("account") ?? "", days: c.req.query("days") })),
  );

  // One day's events, posted or pending (Instagram + YouTube): ?date=YYYY-MM-DD (the workspace's zone, default today);
  // &days=N for that many days from it, up to the Queue's 60 and today.
  app.get(`${P}/day`, async (c) => {
    const tz = await zone(c);
    const date = c.req.query("date") ?? zoneDate(new Date(), tz);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return c.json({ error: "date must be YYYY-MM-DD" }, 400);
    const days = num(c.req.query("days")) ?? 1;
    if (!Number.isInteger(days) || days < 1 || days > 61) return c.json({ error: "days must be 1 to 61" }, 400);
    return c.json({
      date,
      ...(await calendar(c.env, fetcher, { id: me(c).workspaceId, tz }, date, shiftDate(date, days - 1), {
        older: true,
      })),
    });
  });

  // A draft becomes a scheduled item (texts and media in D1); it's approved afterwards like any other item.
  const owned = (fn: (c: C) => Promise<unknown>) => async (c: C) => {
    try {
      return c.json(await fn(c));
    } catch (e) {
      if (e instanceof ScheduleError) return c.json({ error: e.message, ...(e.extra ?? {}) }, e.status);
      if (e instanceof UploadError) return c.json({ error: e.message }, e.status);
      throw e;
    }
  };
  app.post(
    `${P}/drafts/:id/schedule`,
    owned(async (c) =>
      scheduleDraft(
        c.env,
        fetcher,
        c.req.param("id") ?? "",
        await body(c),
        nowS(),
        await zone(c),
        me(c).workspaceId,
        userOf(c),
      ),
    ),
  );
  // Uploads from the app: the store's upload target per file (the browser sends the bytes straight to it), then the draft.
  app.post(
    `${P}/uploads/start`,
    owned(async (c) => startUpload(c.env, fetcher, await body(c), me(c).workspaceId)),
  );
  app.post(
    `${P}/drafts/new`,
    owned(async (c) => draftFromUploads(c.env, fetcher, await body(c), nowS(), me(c).workspaceId, userOf(c))),
  );
  // What went wrong on a device (upload failures): kept in the audit log of the caller's workspace, read in the
  // dashboard's audit page.
  app.post(`${P}/client-error`, async (c) => {
    const b = await body(c);
    await c.env.DB.prepare(
      "INSERT INTO audit (at, actor, action, target, detail, user_id, workspace_id) VALUES (?1, ?2, 'client_error', NULL, ?3, ?4, ?5)",
    )
      .bind(
        nowS(),
        `user:${userOf(c)}`,
        auditDetail({ msg: String(b.msg ?? "").slice(0, 300), detail: b.detail ?? null }).slice(0, 2000),
        me(c).userId ?? null,
        me(c).workspaceId,
      )
      .run();
    return c.json({ ok: true });
  });
  // The media stores, for Settings (read-only: they're set up in the dashboard; no settings or secrets here).
  app.get(`${P}/media-stores`, async (c) => {
    const ws = me(c).workspaceId;
    const rows = await storeRows(c.env.DB, { workspaceId: ws });
    const effective = defaultIds(rows, ws).effective;
    return c.json({
      stores: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        own: r.workspaceId === ws,
        default: r.id === effective,
        status: r.status,
        // its own bucket's name; the instance's is the instance admins' to know (as in the dashboard)
        where: r.kind === "s3" && r.workspaceId === ws ? String(r.settings.bucket ?? "") : null,
      })),
    });
  });
  // ---- connecting accounts (Settings): admins and creators connect Instagram and YouTube with the instance's OAuth
  // apps, into their workspace. The provider sends the browser back to the dashboard's callback (the one redirect URL
  // registered in the app), which sends it on to the app's Settings (dashboard/routes.ts).
  const connector = (c: C) => {
    if (!c.get("connects")) throw new ops.ApiError(403, "only the workspace's admins and creators connect accounts");
  };
  app.get(
    `${P}/connections`,
    wrap(async (c) => {
      connector(c);
      const ws = me(c).workspaceId;
      const r = await c.env.DB.prepare(
        "SELECT id, provider, label, status, expires_at FROM connections WHERE workspace_id = ?1 ORDER BY provider, id",
      )
        .bind(ws)
        .all<{ id: string; provider: string; label: string | null; status: string; expires_at: number | null }>();
      const accounts = await listAccounts(c.env.DB, { workspaceId: ws, all: true });
      const apps = await readyAppIds(c.env.DB, ws);
      const platformOf = new Map(connectSpecs().map((k) => [k.provider, k.platform]));
      return {
        connections: r.results.map((x) => ({
          ...x,
          platform: platformOf.get(x.provider) ?? null,
          accounts: accounts.filter((a) => a.connection?.id === x.id).map((a) => a.id),
        })),
        // what can be connected from here: the authorization flows; `ready` once the instance's OAuth app is added
        providers: connectSpecs()
          .filter((k) => k.kind === "oauth2" && k.app && k.authorizeUrl)
          .map((k) => ({ provider: k.provider, label: k.label, platform: k.platform, ready: apps.has(k.app ?? "") })),
      };
    }),
  );
  app.post(
    `${P}/connect/:provider/start`,
    wrap(async (c) => {
      connector(c);
      const b = await body(c);
      try {
        const flow = await startConnect(c.env, c.req.param("provider") ?? "", {
          userId: userOf(c),
          workspaceId: me(c).workspaceId,
          back: "app",
          reconnect: typeof b.reconnect === "string" ? b.reconnect : null,
          nowS: nowS(),
        });
        // only this browser can finish the flow at the dashboard's callback (core/connections.ts authorizeUrl)
        c.header("Set-Cookie", oauthCookie(flow.browser, flow.cookiePath), { append: true });
        return { url: flow.url };
      } catch (e) {
        if (e instanceof ConnectError) throw new ops.ApiError(400, e.message);
        throw e;
      }
    }),
  );
  // The stores the app can upload to (the default first): the upload page offers a choice when there are several.
  app.get(`${P}/uploads/enabled`, async (c) => {
    const stores = await mediaStores(c.env, fetcher, me(c).workspaceId);
    const up = stores.uploadable.sort((a, b) => Number(b === stores.default) - Number(a === stores.default));
    return c.json({ enabled: up.length > 0, stores: up.map((s) => s.id) });
  });
  app.post(
    `${P}/item/texts`,
    owned(async (c) => {
      const b = await body(c);
      return editTexts(c.env, String(b.key ?? ""), b, nowS(), me(c).workspaceId, userOf(c));
    }),
  );

  app.post(`${P}/drafts/:id/refuse`, async (c) => {
    const r = await c.env.DB.prepare(
      "UPDATE drafts SET status = 'refused', updated_at = ?1 WHERE id = ?2 AND status = 'draft' AND workspace_id = ?3 RETURNING id",
    )
      .bind(nowS(), c.req.param("id"), me(c).workspaceId)
      .first();
    if (!r) return c.json({ error: "no open draft" }, 404);
    await audit(c, "draft_refuse", c.req.param("id"), {});
    return c.json({ status: "refused" });
  });

  // The metrics series of an item (and its Trial Reel copy) or of a YouTube upload, for the charts.
  const metricsQuery = (c: C) => ({
    daily: c.req.query("daily") === "1" || c.req.query("daily") === "true",
    from: c.req.query("from"),
    to: c.req.query("to"),
  });
  app.get(
    `${P}/item/metrics`,
    wrap((c) => ops.itemMetrics(opctx(c), { key: c.req.query("key") ?? "", ...metricsQuery(c) })),
  );
  app.get(
    `${P}/video/metrics`,
    wrap((c) => ops.videoMetrics(opctx(c), { video: c.req.query("video") ?? "", ...metricsQuery(c) })),
  );

  // A preview link of an item (its page): made, listed and revoked by the people who plan; never by an agent.
  app.get(`${P}/item/share`, async (c) => {
    const key = c.req.query("key") ?? "";
    const w = me(c).workspaceId;
    if (!(await getItem(c.env.DB, key, w))) return c.json({ error: "this item isn't in the plan any more" }, 404);
    return c.json({
      links: await shareLinks(c.env.DB, c.env.MEDIA_SIGNING_KEY, origin(c), w, key, nowS()),
      comments: await shareComments(c.env.DB, w, key),
    });
  });
  app.post(`${P}/item/share`, async (c) => {
    const key = String((await body(c)).key ?? "");
    if (!/^(reel|post):/.test(key) || !(await getItem(c.env.DB, key, me(c).workspaceId)))
      return c.json({ error: "this item isn't in the plan any more" }, 404);
    const link = await createShareLink(
      c.env.DB,
      c.env.MEDIA_SIGNING_KEY,
      origin(c),
      { workspaceId: me(c).workspaceId, key, userId: userOf(c) },
      nowS(),
    );
    if (!link) return c.json({ error: "this item isn't in the plan any more" }, 404);
    await audit(c, "share_create", key, { id: link.id });
    return c.json(link);
  });
  app.post(`${P}/item/share/revoke`, async (c) => {
    const id = String((await body(c)).id ?? "");
    if (!(await revokeShareLink(c.env.DB, me(c).workspaceId, id, nowS())))
      return c.json({ error: "no such link" }, 404);
    await audit(c, "share_revoke", id, {});
    return c.json({ revoked: true });
  });

  /** Why a repeat can't be set on the item (null: it can): a published, app-made Instagram post with media. */
  const repeatProblem = async (c: C, i: NonNullable<Awaited<ReturnType<typeof getItem>>>, live = false) => {
    if (!(await isPosted(c.env.DB, me(c).workspaceId, i.item_key)))
      return { status: 409, message: "only a published post can repeat" };
    const acc = await findAccount(c.env.DB, i.account, me(c).workspaceId);
    if (i.content !== "db" || !i.media || platform(acc?.platform ?? "")?.id === "youtube" || i.format === "story")
      return { status: 400, message: "only a post made in the app, not a YouTube video or a Story, can repeat" };
    // S3 ids are keys: cleanup's move to _posted/ renamed them (Drive ids, the instance's or a workspace's own, and
    // a local store's inodes survive a move)
    const moved = await c.env.DB.prepare(
      "SELECT 1 AS x FROM media_cleanup WHERE workspace_id = ?1 AND item_key = ?2 AND moved_at IS NOT NULL AND store NOT LIKE 'drive%' AND store NOT LIKE 'local%' LIMIT 1",
    )
      .bind(me(c).workspaceId, i.item_key)
      .first();
    // the POST also asks the store: the files may be gone for another reason
    const stores = live ? await mediaStores(c.env, fetcher, me(c).workspaceId) : null;
    let gone = false;
    for (const ref of live ? (JSON.parse(i.media) as MediaRef[]) : []) {
      const store = stores?.for(ref);
      if (!store || !(await store.stat(ref.id))) gone = true;
    }
    if (moved || gone)
      return { status: 409, message: "its media was moved to _posted/: upload it again as a new draft" };
    return null;
  };

  // One item as it would be published, with short-lived links to preview its media.
  app.get(`${P}/item`, async (c) => {
    const tz = await zone(c);
    const r = await resolveItem(c.env, fetcher, c.req.query("key") ?? "", tz, me(c).workspaceId);
    if (!r) return c.json({ error: "this item isn't in the plan any more" }, 404);
    const stores = await mediaStores(c.env, fetcher, me(c).workspaceId);
    const media = await Promise.all(
      r.media.map(async (m) => {
        const store = stores.for(m);
        return { ...m, url: store ? await preview(c, store, m) : null };
      }),
    );
    const p = r.posted ? await getPosted(c.env.DB, me(c).workspaceId, r.key) : null;
    const published = p ? { at: zoneStamp(p.published_at, tz), permalink: p.permalink } : null;
    // What the page shows: approve/options gets it back and refuses if the item changed since (nothing approved unseen).
    const fingerprint = await sha256Hex(JSON.stringify(await snapshot(r)));
    const ctx = opctx(c);
    const results = p ? await ops.results24h(ctx, r.key, p.published_at) : null;
    // The Trial Reel copy: the Reel's switch (default: its account's), then the copy's state once it's queued.
    const reel = r.postFormat === "video" || (r.postFormat === null && r.media.length === 1 && isVideo(r.media[0]));
    const plan = reel ? await getItem(c.env.DB, r.key, me(c).workspaceId) : null;
    const sw = plan ? await trialFor(c.env.DB, plan) : null;
    let trial: Record<string, unknown> | null = null;
    if (sw && (sw.capable || sw.explicit)) {
      const [t, job] = await Promise.all([
        c.env.DB.prepare(
          "SELECT permalink, published_at, at FROM trial_posts WHERE item_key = ?1 AND workspace_id = ?2",
        )
          .bind(r.key, me(c).workspaceId)
          .first<{ permalink: string | null; published_at: number | null; at: number }>(),
        c.env.DB.prepare("SELECT state, last_error FROM jobs WHERE item_key = ?1 AND workspace_id = ?2")
          .bind(`trial:${r.key}`, me(c).workspaceId)
          .first<{ state: string; last_error: string | null }>(),
      ]);
      trial = {
        on: sw.on,
        capable: sw.capable,
        mode: sw.mode,
        byDefault: sw.byDefault,
        explicit: sw.explicit,
        state: t ? "published" : (job?.state ?? "planned"),
        error: job?.last_error ?? null,
        permalink: t?.permalink ?? null,
        at: t?.published_at != null ? zoneStamp(t.published_at, tz) : null,
        results: t ? await ops.results24h(ctx, `trial:${r.key}`, t.published_at ?? t.at) : null,
      };
    }
    // A failed job: approving again starts it over, unless its post may be live (tick.ts reopens()).
    const job = await c.env.DB.prepare(
      "SELECT state, due_at, last_error, media_id, payload FROM jobs WHERE item_key = ?1 AND workspace_id = ?2",
    )
      .bind(r.key, me(c).workspaceId)
      .first<{ state: string; due_at: number; last_error: string | null; media_id: string | null; payload: string }>();
    const failed =
      job?.state === "failed" ? { error: job.last_error, again: !mayBeLive(job, JSON.parse(job.payload)) } : null;
    // a YouTube upload's phase (uploading, processing, ready…); null for anything else
    const progress = job ? uploadProgress(job) : null;
    let repeat: Record<string, unknown> | null = null;
    let repeatable = false;
    if (p) {
      const rule = await c.env.DB.prepare(
        "SELECT every_days, until_at, times, made, next_at FROM repeats WHERE workspace_id = ?1 AND item_key = ?2",
      )
        .bind(me(c).workspaceId, r.key)
        .first<{
          every_days: number;
          until_at: number | null;
          times: number | null;
          made: number;
          next_at: number | null;
        }>();
      if (rule)
        repeat = {
          everyDays: rule.every_days,
          until: rule.until_at ? zoneDate(new Date(rule.until_at * 1000), tz) : null,
          times: rule.times,
          made: rule.made,
          next: rule.next_at ? zoneStamp(rule.next_at, tz) : null,
        };
      const plan = await getItem(c.env.DB, r.key, me(c).workspaceId);
      repeatable = plan ? (await repeatProblem(c, plan)) === null : false;
    }
    return c.json({ ...r, media, published, fingerprint, results, trial, failed, progress, repeat, repeatable });
  });

  // Approve: options bind the passkey challenge to a snapshot of what was shown (the page's fingerprint must still match
  // the item); verify re-resolves and compares again.
  app.post(`${P}/approve/options`, async (c) => {
    const b = await body(c);
    const key = String(b.key ?? "");
    const r = await resolveItem(c.env, fetcher, key, await zone(c), me(c).workspaceId);
    if (!r) return c.json({ error: "this item isn't in the plan any more" }, 404);
    if (r.problems.length) return c.json({ error: "can't approve yet", problems: r.problems }, 409);
    const snap = await snapshot(r);
    if (b.fingerprint !== undefined && b.fingerprint !== (await sha256Hex(JSON.stringify(snap))))
      return c.json(
        { error: "it changed since you opened it: check the new version, then approve", changed: true },
        409,
      );
    return c.json(await authenticationOptions(c.env, c.env.RP_ID, "approve", snap, nowS(), userOf(c)));
  });

  app.post(`${P}/approve/verify`, async (c) => {
    const b = await body(c);
    const v = await verifyAuthentication(
      c.env,
      verifiers,
      c.env.RP_ID,
      origin(c),
      String(b.challengeId ?? ""),
      "approve",
      b.response as { id?: string },
      nowS(),
      userOf(c),
    );
    if (!v) return c.json({ error: "passkey check failed" }, 401);
    const shown = v.data as Snapshot;
    if (!shown || typeof shown.key !== "string") return c.json({ error: "passkey check failed" }, 401); // e.g. a resume challenge
    const r = await resolveItem(c.env, fetcher, shown.key, await zone(c), me(c).workspaceId);
    if (!r || r.problems.length)
      return c.json({ error: "the item can't be approved any more", problems: r?.problems ?? [] }, 409);
    const now = await snapshot(r);
    if (!sameSnapshot(shown, now))
      return c.json(
        { error: "it changed since you opened it: check the new version, then approve", changed: true },
        409,
      );
    await writeApproval(c.env, now, new Date(), userOf(c), BY);
    await audit(c, "approve", shown.key, { due_at: shown.dueAt, media: shown.media.length });
    return c.json({ approved: true, key: shown.key, due: r.due });
  });

  // Pause and resume the session's workspace (resume needs a passkey: no API key can do it).
  app.post(
    `${P}/pause`,
    wrap(async (c) => ops.pause(opctx(c), String((await body(c)).reason ?? "paused from the app"))),
  );
  // Resuming can release approved items at once, so it needs a fresh passkey assertion, like approving. The challenge
  // reuses the "approve" purpose, tagged { action: "resume" }; each verify route rejects the other's challenges.
  app.post(`${P}/resume/options`, async (c) =>
    c.json(await authenticationOptions(c.env, c.env.RP_ID, "approve", { action: "resume" }, nowS(), userOf(c))),
  );
  app.post(`${P}/resume/verify`, async (c) => {
    const b = await body(c);
    const v = await verifyAuthentication(
      c.env,
      verifiers,
      c.env.RP_ID,
      origin(c),
      String(b.challengeId ?? ""),
      "approve",
      b.response as { id?: string },
      nowS(),
      userOf(c),
    );
    if (!v || (v.data as { action?: string } | null)?.action !== "resume")
      return c.json({ error: "passkey check failed" }, 401);
    return c.json(await ops.resume(opctx(c)));
  });
  // Moving a scheduled YouTube video's release date needs a fresh passkey assertion too. The challenge binds the video
  // and the instant ({ action: "release", video, at }), so verify moves exactly what the owner confirmed.
  app.post(
    `${P}/youtube/release/options`,
    wrap(async (c) => {
      const b = await body(c);
      const video = String(b.video ?? "");
      if (!video) throw new ops.ApiError(400, "give the video id");
      let at: number | null | undefined;
      try {
        at = dueFrom({ date: b.date, time: b.time }, "video", await zone(c));
      } catch (e) {
        if (e instanceof WhenError) throw new ops.ApiError(400, e.message);
        throw e;
      }
      if (typeof at !== "number") throw new ops.ApiError(400, "give a date and time");
      return authenticationOptions(c.env, c.env.RP_ID, "approve", { action: "release", video, at }, nowS(), userOf(c));
    }),
  );
  app.post(`${P}/youtube/release/verify`, async (c) => {
    const b = await body(c);
    const v = await verifyAuthentication(
      c.env,
      verifiers,
      c.env.RP_ID,
      origin(c),
      String(b.challengeId ?? ""),
      "approve",
      b.response as { id?: string },
      nowS(),
      userOf(c),
    );
    const bound = v?.data as { action?: string; video?: string; at?: number } | null | undefined;
    if (!v || bound?.action !== "release" || !bound.video || typeof bound.at !== "number")
      return c.json({ error: "passkey check failed" }, 401);
    const { video, at } = bound;
    try {
      return c.json(
        await moveRelease(c.env, fetcher, {
          workspaceId: me(c).workspaceId,
          videoId: video,
          at,
          nowS: nowS(),
          tz: await zone(c),
          actor: { kind: "owner", userId: userOf(c) },
        }),
      );
    } catch (e) {
      if (e instanceof ReleaseError) return c.json({ error: e.message }, releaseStatus(e) as 400);
      throw e;
    }
  });
  // Hold or release one item (no passkey: holding only stops it; the approval is kept, so releasing restores it).
  app.post(
    `${P}/item/hold`,
    wrap(async (c) => {
      const b = await body(c);
      return ops.planUpdate(opctx(c), { key: String(b.key ?? ""), hold: b.hold === true });
    }),
  );

  // The comments inbox: others' comments on the workspace's recent posts and Shorts, newest first, with the post's name.
  app.get(`${P}/comments`, async (c) => {
    const r = await c.env.DB.prepare(
      `SELECT k.id, k.platform, k.account, k.media_id, k.item_key, k.author, k.text, k.at, k.seen, k.reply_text, k.replied_at,
              p.title, p.name, x.permalink
         FROM comments k LEFT JOIN plan_items p ON p.item_key = k.item_key AND p.workspace_id = k.workspace_id
         LEFT JOIN posted x ON x.item_key = k.item_key AND x.workspace_id = k.workspace_id
        WHERE k.own = 0 AND k.workspace_id = ?1 ORDER BY k.at DESC LIMIT 100`,
    )
      .bind(me(c).workspaceId)
      .all();
    return c.json({ comments: r.results });
  });
  app.get(`${P}/comments/unseen`, async (c) =>
    c.json({
      n:
        (
          await c.env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE own = 0 AND seen = 0 AND workspace_id = ?1")
            .bind(me(c).workspaceId)
            .first<{ n: number }>()
        )?.n ?? 0,
    }),
  );
  app.post(`${P}/comments/seen`, async (c) => {
    await c.env.DB.prepare("UPDATE comments SET seen = 1 WHERE own = 0 AND seen = 0 AND workspace_id = ?1")
      .bind(me(c).workspaceId)
      .run();
    return c.json({ ok: true });
  });
  app.post(`${P}/comments/:id/reply`, async (c) => {
    const text = String((await body(c)).text ?? "")
      .trim()
      .slice(0, 2000);
    if (!text) return c.json({ error: "write a reply first" }, 400);
    try {
      return c.json(await replyToComment(c.env, fetcher, c.req.param("id") ?? "", text, nowS(), me(c).workspaceId));
    } catch (e) {
      return c.json({ error: `the reply didn't go out: ${(e as Error).message}` }, 502);
    }
  });

  // A video's cover frame: ms into the video (Instagram's thumb_offset). Not part of the approval fingerprint,
  // like the location: it's a setting of the post, not its content.
  app.post(
    `${P}/item/cover`,
    wrap(async (c) => {
      const b = await body(c);
      const key = String(b.key ?? "");
      if (await isPosted(c.env.DB, me(c).workspaceId, key)) throw new ops.ApiError(409, "it was already published");
      const ms = b.ms === null ? null : Math.round(Number(b.ms));
      if (ms !== null && !(Number.isFinite(ms) && ms >= 0 && ms <= 15 * 60_000))
        throw new ops.ApiError(400, "ms: 0 to 15 minutes");
      if (!(await setOption(c, key, "coverMs", ms))) throw new ops.ApiError(404, `${key} isn't planned`);
      return { key, cover_ms: ms };
    }),
  );

  // The location from a pasted Instagram location link or a place id.
  // Trial Reels: one Reel's mode (regular, trial, both, or null for the account's default) and the account's default.
  app.post(
    `${P}/item/trial`,
    wrap(async (c) => {
      const b = await body(c);
      const key = String(b.key ?? "");
      if (await isPosted(c.env.DB, me(c).workspaceId, key)) throw new ops.ApiError(409, "it was already published");
      // `on` is the pre-modes body, still sent by a PWA cached from before the deploy
      const mode = b.mode ?? (typeof b.on === "boolean" ? trialModeOf(b.on) : null);
      if (mode !== null && trialModeOf(mode) !== mode) throw new ops.ApiError(400, "mode is regular, trial or both");
      const i = await getItem(c.env.DB, key, me(c).workspaceId);
      if (!i) throw new ops.ApiError(404, `${key} isn't planned`);
      // only a Reel (a video, or a post not yet decided) can go out as a Trial Reel
      if ((mode === "trial" || mode === "both") && i.format && i.format !== "video")
        throw new ops.ApiError(409, "Trial Reels are for Reels only");
      if ((mode === "trial" || mode === "both") && !(await trialFor(c.env.DB, i)).capable)
        throw new ops.ApiError(409, "Trial Reels aren't possible on this account");
      const r = await setOption(c, key, "trial", mode);
      if (!r) throw new ops.ApiError(404, `${key} isn't planned`);
      await audit(c, "item_trial", key, { mode });
      return { key, ...(await trialFor(c.env.DB, r)) };
    }),
  );
  // Repeat a published post on a cycle: each copy becomes a draft a few days ahead and is approved on its own
  // (core/repeats.ts). `every: null` stops the series.
  app.post(
    `${P}/item/repeat`,
    wrap(async (c) => {
      const b = await body(c);
      const key = String(b.key ?? "");
      const ws = me(c).workspaceId;
      const i = await getItem(c.env.DB, key, ws);
      if (!i) throw new ops.ApiError(404, `${key} isn't planned`);
      if (b.every === null) {
        // the row stays, ended: cleanup holds the files until the copies made are posted
        await c.env.DB.prepare(
          "UPDATE repeats SET next_at = NULL, updated_at = ?3 WHERE workspace_id = ?1 AND item_key = ?2",
        )
          .bind(ws, key, nowS())
          .run();
        await audit(c, "item_repeat", key, { off: true });
        return { key, repeat: null };
      }
      const problem = await repeatProblem(c, i, true);
      if (problem) throw new ops.ApiError(problem.status, problem.message);
      const everyDays = Number(b.every) * (b.unit === "weeks" ? 7 : 1);
      if (!Number.isInteger(everyDays) || everyDays < 1 || everyDays > 365)
        throw new ops.ApiError(400, "every: 1 to 365 days");
      const times = b.times === undefined || b.times === null ? null : Number(b.times);
      if (times !== null && !(Number.isInteger(times) && times >= 1 && times <= 52))
        throw new ops.ApiError(400, "times: 1 to 52");
      const until = b.until === undefined || b.until === null || b.until === "" ? null : String(b.until);
      if (until === null && times === null) throw new ops.ApiError(400, "give an end date or a number of copies");
      const tz = await zone(c);
      const untilAt = until === null ? null : zoneToUnix(until, "23:59", tz);
      if (until !== null && untilAt === null) throw new ops.ApiError(400, "until: a date, YYYY-MM-DD");
      const now = nowS();
      const posted = await getPosted(c.env.DB, ws, key);
      // From beyond the lead window: saving a rule again never remakes a copy, they were all due before it
      const anchor = i.due_at ?? posted?.published_at ?? now;
      const first = nextRepeat(anchor, everyDays, tz, now + REPEAT_LEAD_S);
      if (untilAt !== null && first > untilAt) throw new ops.ApiError(400, "no repeat falls before that date");
      const made =
        (
          await c.env.DB.prepare("SELECT made FROM repeats WHERE workspace_id = ?1 AND item_key = ?2")
            .bind(ws, key)
            .first<{ made: number }>()
        )?.made ?? 0;
      if (times !== null && times <= made)
        throw new ops.ApiError(400, `${made} copies were already made: give a higher number`);
      await c.env.DB.prepare(
        `INSERT INTO repeats (workspace_id, item_key, every_days, tz, until_at, times, made, anchor_at, next_at, created_by, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?10, ?7, ?8, ?9, ?9)
         ON CONFLICT (workspace_id, item_key) DO UPDATE SET every_days = excluded.every_days, tz = excluded.tz,
           until_at = excluded.until_at, times = excluded.times, anchor_at = excluded.anchor_at, next_at = excluded.next_at,
           updated_at = excluded.updated_at`,
      )
        .bind(ws, key, everyDays, tz, untilAt, times, first, userOf(c), now, anchor)
        .run();
      await audit(c, "item_repeat", key, { every_days: everyDays, until, times });
      return {
        key,
        repeat: { everyDays, until, times, made, next: zoneStamp(first, tz) },
      };
    }),
  );
  // A YouTube video's settings (visibility, made for kids, category); null clears one back to the channel's default.
  app.post(
    `${P}/item/youtube`,
    wrap(async (c) => {
      const b = await body(c);
      const key = String(b.key ?? "");
      const i = await getItem(c.env.DB, key, me(c).workspaceId);
      if (!i) throw new ops.ApiError(404, `${key} isn't planned`);
      const acc = await findAccount(c.env.DB, i.account, me(c).workspaceId);
      const plat = platform(acc?.platform ?? "");
      if (plat?.id !== "youtube") throw new ops.ApiError(400, "only a YouTube video has these settings");
      if (await isPosted(c.env.DB, me(c).workspaceId, key)) throw new ops.ApiError(409, "it was already published");
      const patch: Record<string, unknown> = {};
      for (const k of ["madeForKids", "privacy", "category"]) if (k in b) patch[k] = b[k];
      try {
        validateOptions(plat, "video", patch);
      } catch (e) {
        if (e instanceof OptionsError) throw new ops.ApiError(400, e.message);
        throw e;
      }
      let latest: typeof i | null = i;
      for (const [k, v] of Object.entries(patch)) latest = await setOption(c, key, k, v ?? null);
      await audit(c, "item_youtube", key, patch);
      return { key, settings: youtubeSettings(itemOptions(latest ?? i), acc?.settings ?? {}) };
    }),
  );
  app.post(
    `${P}/item/location`,
    wrap(async (c) => {
      const b = await body(c);
      const key = String(b.key ?? "");
      if (await isPosted(c.env.DB, me(c).workspaceId, key)) throw new ops.ApiError(409, "it was already published");
      const raw = String(b.location ?? "").trim();
      const id = raw ? (/\/explore\/locations\/(\d+)/.exec(raw)?.[1] ?? (/^\d{5,25}$/.test(raw) ? raw : null)) : null;
      if (raw && !id)
        throw new ops.ApiError(
          400,
          "paste an Instagram location link (instagram.com/explore/locations/…) or the place's number",
        );
      return ops.planUpdate(opctx(c), { key, location: id });
    }),
  );

  // The item's display name (the item page): only what the app shows; its key, files and approval are untouched.
  app.post(
    `${P}/item/title`,
    wrap(async (c) => {
      const b = await body(c);
      const key = String(b.key ?? "");
      const title =
        typeof b.title === "string" && b.title.trim() ? b.title.trim().replace(/\s+/g, " ").slice(0, 80) : null;
      const r = await c.env.DB.prepare(
        "UPDATE plan_items SET title = ?1, updated_at = ?3, updated_by = ?5 WHERE item_key = ?2 AND workspace_id = ?4 RETURNING item_key",
      )
        .bind(title, key, nowS(), me(c).workspaceId, BY)
        .first();
      if (!r) throw new ops.ApiError(404, `${key} isn't planned`);
      return { key, title };
    }),
  );

  // Change when an item goes out (the item page). Same rules as plan_update: one item per account per hour, and an
  // approved item needs approving again for the new time. A published item stays where it went out.
  app.post(
    `${P}/item/reschedule`,
    wrap(async (c) => {
      const b = await body(c);
      const key = String(b.key ?? "");
      if (await isPosted(c.env.DB, me(c).workspaceId, key)) throw new ops.ApiError(409, "it was already published");
      if (!b.date) throw new ops.ApiError(400, "pick a date");
      return ops.planUpdate(opctx(c), { key, date: String(b.date), time: b.time ? String(b.time) : null });
    }),
  );

  // Switch the app's session to another workspace the person can open (session.ts openWorkspace, creators included).
  app.post(
    `${P}/session/workspace`,
    wrap(async (c) => {
      // the app's session only: the dashboard's keeps its own workspace
      const token = readCookie(c.req.header("Cookie"), "pwa");
      const id = String((await body(c)).id ?? "");
      // the session's user, with or without a workspace now: mayOpen decides where they may go
      const w = token && (await openWorkspace(c.env.DB, token, c.get("session").userId, id, nowS()));
      if (!w) throw new ops.ApiError(403, "you can't open that workspace");
      return { ok: true, id: w.id };
    }),
  );
  // Leaving the app's workspace (session.ts leaveWorkspace): refused for its last admin (409); written in the left
  // workspace's audit before the membership goes.
  app.post(
    `${P}/session/leave`,
    wrap(async (c) => {
      const token = readCookie(c.req.header("Cookie"), "pwa");
      const id = me(c).workspaceId;
      if (!token) throw new ops.ApiError(401, "sign in");
      try {
        await leaveWorkspace(c.env.DB, token, userOf(c), id, nowS());
      } catch (e) {
        if (e instanceof MemberError) throw new ops.ApiError(e.status, e.message);
        throw e;
      }
      await audit(c, "member_leave", `user:${userOf(c)}`, {});
      return { left: id };
    }),
  );
  // The signed-in user's own time zone (null: the workspace's). Only how times are shown and entered changes: the
  // database keeps UTC, so nothing planned moves.
  app.post(
    `${P}/me/timezone`,
    wrap(async (c) => {
      const tz = (await body(c)).timezone;
      try {
        await setUserZone(c.env.DB, userOf(c), tz ? String(tz) : null);
      } catch (e) {
        throw new ops.ApiError(400, (e as Error).message);
      }
      await audit(c, "user_timezone", userOf(c), { timezone: tz ?? null });
      return { timezone: await zone(c), workspaceTimezone: await workspaceZone(c.env.DB, me(c).workspaceId) };
    }),
  );

  // The signed-in person's own theme (users.theme), shared with the dashboard: light, dark, or system (the device's).
  app.post(
    `${P}/me/theme`,
    wrap(async (c) => {
      let theme: Theme;
      try {
        theme = themeOf((await body(c)).theme);
      } catch (e) {
        throw new ops.ApiError(400, (e as Error).message);
      }
      await setUserTheme(c.env.DB, userOf(c), theme);
      return { theme };
    }),
  );

  // The signed-in person's own name (users.name), the same in every workspace; empty goes back to the email's start.
  app.post(
    `${P}/me/name`,
    wrap(async (c) => {
      const name = nameOf((await body(c)).name);
      await setUserName(c.env.DB, userOf(c), name);
      await audit(c, "user_name", userOf(c), { name });
      return { you: await youOf(c.env.DB, userOf(c), me(c).workspaceId) };
    }),
  );
  // The name this workspace shows for them. Like the notification settings, only for a member: an instance admin
  // visiting a workspace they're not in has no membership to name.
  app.post(
    `${P}/me/display-name`,
    wrap(async (c) => {
      const { workspaceId } = me(c);
      const userId = userOf(c);
      const m = await c.env.DB.prepare("SELECT role FROM memberships WHERE workspace_id = ?1 AND user_id = ?2")
        .bind(workspaceId, userId)
        .first<{ role: string }>();
      if (!m) throw new ops.ApiError(403, "you're not a member of this workspace");
      const name = nameOf((await body(c)).name);
      await setDisplayName(c.env.DB, workspaceId, userId, name);
      await audit(c, "member_name", userId, { name });
      return { you: await youOf(c.env.DB, userId, workspaceId) };
    }),
  );

  // Web Push subscriptions for this device: they belong to the signed-in user, in no particular workspace (each
  // workspace's notes reach the members it should, core/push.ts), and only a browser push service's endpoint is taken
  // (Bongsu sends requests to it).
  app.post(`${P}/push/subscribe`, async (c) => {
    const b = (await body(c)) as { endpoint?: string; keys?: { p256dh?: string; auth?: string }; device?: string };
    const key = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_=-]{8,200}$/.test(v);
    if (typeof b.endpoint !== "string" || b.endpoint.length > 1000 || !isPushEndpoint(b.endpoint))
      return c.json({ error: "not a browser push service's address" }, 400);
    if (!key(b.keys?.p256dh) || !key(b.keys?.auth)) return c.json({ error: "bad subscription" }, 400);
    const { userId } = me(c);
    if (!userId) return c.json({ error: "sign in" }, 401);
    // the same device signed in as someone else moves to them
    await c.env.DB.prepare(
      `INSERT INTO push_subs (endpoint, p256dh, auth, device, created_at, user_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device,
         user_id = excluded.user_id`,
    )
      .bind(b.endpoint, b.keys!.p256dh, b.keys!.auth, String(b.device ?? "").slice(0, 80) || null, nowS(), userId)
      .run();
    return c.json({ subscribed: true });
  });
  // A test to the caller's own devices only, whatever their notification settings.
  app.post(`${P}/push/test`, async (c) => {
    const { userId } = me(c);
    if (!userId) return c.json({ error: "sign in" }, 401);
    return c.json(
      await sendPush(
        c.env,
        fetcher,
        { title: "Bongsu", body: "Push notifications work on this device.", url: "/#/settings" },
        nowS(),
        { userId },
      ),
    );
  });

  // The signed-in person's own notification groups in the session's workspace (core/notify-prefs.ts): what they
  // changed from their role's defaults. A person's own settings, so no scope; an agent key never reaches /app-api.
  const prefsFor = async (c: C) => {
    const { workspaceId } = me(c);
    const userId = userOf(c);
    // the person's own membership role, as push delivery uses (core/notify-prefs.ts receivers): an instance admin
    // visiting a workspace they're not in gets no notes from it, so has nothing to set
    const m = await c.env.DB.prepare("SELECT role FROM memberships WHERE workspace_id = ?1 AND user_id = ?2")
      .bind(workspaceId, userId)
      .first<{ role: string }>();
    if (!m || !isRole(m.role))
      return c.json({ error: "you get no notifications from a workspace you're not a member of" }, 403);
    return { workspaceId, userId, role: m.role };
  };
  app.get(`${P}/notify-prefs`, async (c) => {
    const who = await prefsFor(c);
    if (who instanceof Response) return who;
    return c.json({ groups: await effectivePrefs(c.env.DB, who.workspaceId, who.userId, who.role) });
  });
  app.put(`${P}/notify-prefs`, async (c) => {
    const who = await prefsFor(c);
    if (who instanceof Response) return who;
    const b = await body(c);
    if (!isNoteGroup(b.grp)) return c.json({ error: "unknown group" }, 400);
    if (typeof b.enabled !== "boolean") return c.json({ error: "enabled is true or false" }, 400);
    await setPref(c.env.DB, who.workspaceId, who.userId, who.role, b.grp, b.enabled, nowS());
    return c.json({ groups: await effectivePrefs(c.env.DB, who.workspaceId, who.userId, who.role) });
  });

  // Reusable texts (core/snippets.ts): copied into a text on the client, so nothing here touches an approval.
  const snippetsBody = async (c: C) => ({
    snippets: await listSnippets(c.env.DB, me(c).workspaceId),
    accounts: (await listAccounts(c.env.DB, { workspaceId: me(c).workspaceId, all: true })).map((a) => a.id),
  });
  app.get(`${P}/snippets`, async (c) => c.json(await snippetsBody(c)));
  app.post(`${P}/snippets`, async (c) => {
    const b = await body(c);
    const problem = snippetProblem(b);
    if (problem) return c.json({ error: problem }, 400);
    const workspaceId = me(c).workspaceId;
    const acc = b.account == null ? null : await findAccount(c.env.DB, b.account as string, workspaceId);
    if (b.account != null && !acc) return c.json({ error: "no such account" }, 400);
    const id = await saveSnippet(
      c.env.DB,
      workspaceId,
      { id: b.id as string | undefined, name: b.name as string, text: b.text as string, account: acc?.id ?? null },
      nowS(),
    );
    if (!id) return c.json({ error: "no such snippet" }, 404);
    return c.json(await snippetsBody(c));
  });
  app.delete(`${P}/snippets/:id`, async (c) => {
    if (!(await deleteSnippet(c.env.DB, me(c).workspaceId, c.req.param("id"))))
      return c.json({ error: "no such snippet" }, 404);
    return c.json(await snippetsBody(c));
  });

  return app;
}

/** The picker's list with the name each workspace shows for the person, from one batched lookup. */
const withShownAs = async <W extends { id: string }>(db: Db, userId: string, list: W[]) => {
  const names = await memberNamesIn(
    db,
    userId,
    list.map((w) => w.id),
  );
  return list.map((w) => ({ ...w, shownAs: names.get(w.id) ?? null }));
};

/** `you` in GET /app-api/me: the person's own name, the display name in the workspace, and what the workspace shows. */
const youOf = async (db: Db, userId: string, workspaceId: string | null) => {
  const u = await db
    .prepare("SELECT name, email, theme FROM users WHERE id = ?1")
    .bind(userId)
    .first<{ name: string | null; email: string | null; theme: string | null }>();
  const m = workspaceId
    ? await db
        .prepare("SELECT display_name FROM memberships WHERE workspace_id = ?1 AND user_id = ?2")
        .bind(workspaceId, userId)
        .first<{ display_name: string | null }>()
    : null;
  return {
    name: u?.name ?? null,
    emailName: localPart(u?.email ?? null),
    displayName: m?.display_name ?? null,
    shownAs: workspaceId ? await memberName(db, userId, workspaceId) : null,
    // light or dark, null for the device's: the same as in the dashboard
    theme: u?.theme ?? null,
  };
};

/** The session's workspace as the app sees it: who it is and where its files live. */
const workspaceOf = async (db: Db, workspaceId: string) => {
  const ref = await workspaceRef(db, workspaceId);
  return ref && { ...ref, mediaFolder: (await workspaceSettings(db, workspaceId)).mediaFolder };
};
