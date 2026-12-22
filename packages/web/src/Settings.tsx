// The Settings tab: you, notifications, time zone, connections, media stores and the version.

import { startAuthentication } from "@simplewebauthn/browser";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type NoteGroup, type NotifyPrefs, notifyPrefs, type SnippetsAnswer, setNotifyPref } from "./api";
import {
  BRAND,
  badge,
  ConfirmButton,
  cachePrune,
  ICON,
  LegalLinks,
  type Me,
  platformIcon,
  platformName,
  Switch,
  useLoad,
  useShared,
} from "./common";
import { type Key, t } from "./i18n";
import { applyTheme, type ThemeChoice } from "./theme";

const b64ToBytes = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** This app's version, and whether the deployed one is newer (an installed PWA can run an older copy). */
export function VersionInfo({ me }: { me: Me }) {
  const [live, setLive] = useState<{ commit: string; built: string } | null>(null);
  useEffect(() => {
    fetch("/version.json", { cache: "no-store" })
      .then((r) => r.json())
      .then(setLive)
      .catch(() => {});
  }, []);
  const v = __APP_VERSION__;
  const behind = live && live.commit !== v.commit && live.built > v.built; // "YYYY-MM-DD HH:MM UTC" sorts as text
  return (
    <div className="ds-card">
      <div className="ds-card__body">
        <h2>{t("settings.version")}</h2>
        <p className="small">
          {t("settings.app")} {v.version} <code>{v.commit}</code>
          {t("settings.built", { built: v.built })}
          {live && !behind && <span className="muted"> {t("settings.upToDate")}</span>}
        </p>
        {me.server && (
          <p className="small">
            {t("settings.server")} {me.server.version} <code>{me.server.commit ?? t("settings.unknownCommit")}</code>
          </p>
        )}
        {behind && (
          <p className="small warn">
            {t("settings.newer")}
            <code>{live.commit}</code>
            {t("settings.newerEnd", { built: live.built })}{" "}
            <button
              className="ds-btn ds-btn--secondary ds-btn--lg"
              onClick={() =>
                navigator.serviceWorker
                  ?.getRegistration()
                  .then((r) => r?.update())
                  .finally(() => location.reload())
              }
            >
              {t("settings.update")}
            </button>
          </p>
        )}
        <LegalLinks />
      </div>
    </div>
  );
}

/** Where the media are read from: the stores set up in the dashboard, read-only here. */
function MediaStoresCard() {
  const { data } = useLoad<{
    stores: { id: string; kind: string; own: boolean; default: boolean; status: string; where: string | null }[];
  }>("media-stores");
  if (!data) return null;
  const name = (k: string) => (k === "drive" || k === "s3" || k === "local" ? t(`store.${k}`) : k);
  return (
    <div className="ds-card">
      <div className="ds-card__body">
        <h2>{t("settings.media")}</h2>
        {data.stores.length === 0 ? (
          <p className="small warn">{t("settings.mediaNone")}</p>
        ) : (
          <ul className="small">
            {data.stores.map((s) => (
              <li key={s.id}>
                {name(s.kind)}
                {s.where && <code> {s.where}</code>}
                {s.default && <span className="muted"> ({t("settings.mediaDefault")})</span>}
                {s.status !== "ok" && <span className="warn"> · {t("settings.mediaBroken")}</span>}
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">{t("settings.mediaNote")}</p>
      </div>
    </div>
  );
}

type Connections = {
  connections: {
    id: string;
    provider: string;
    platform: string | null;
    label: string | null;
    status: string;
    accounts: string[];
  }[];
  providers: { provider: string; platform: string; ready: boolean }[];
};

/** The workspace's Instagram and YouTube connections, for its admins and creators: Connect sends the browser to the
 *  provider with the instance's OAuth app, and the provider's way back lands here with `?connected=` or `?error=`. */
function ConnectCard() {
  const { data } = useLoad<Connections>("connections");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.hash.split("?")[1] ?? "");
    const connected = q.get("connected");
    const error = q.get("error");
    if (connected === null && error === null) return;
    if (connected !== null)
      setMsg({ text: t("settings.connected", { label: connected, n: Number(q.get("accounts") ?? 0) }), ok: true });
    else {
      const hint = q.get("hint") === "browser" ? ` ${t("settings.connectBrowserHint")}` : "";
      setMsg({ text: t("settings.connectFailed", { error: error ?? "" }) + hint, ok: false });
    }
    // a reload shouldn't say it again
    history.replaceState(history.state, "", "#/settings");
  }, []);
  const start = async (provider: string, reconnect?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ url: string }>(`connect/${provider}/start`, reconnect ? { reconnect } : {});
      location.href = r.url;
    } catch (e) {
      setMsg({ text: (e as Error).message, ok: false });
      setBusy(false);
    }
  };
  if (!data) return null;
  const ready = data.providers.filter((p) => p.ready);
  return (
    <div className="ds-card">
      <div className="ds-card__body">
        <h2>{t("settings.accounts")}</h2>
        <p className="muted small">{t("settings.accountsNote")}</p>
        {data.connections.length === 0 ? (
          <p className="small muted">{t("settings.connectNone")}</p>
        ) : (
          <ul className="conn-list">
            {data.connections.map((c) => (
              <li key={c.id}>
                {c.platform && platformIcon(c.platform)}
                <span className="conn-list__name">
                  {c.platform && <span className="vh">{platformName(c.platform)}: </span>}
                  {c.label ?? c.provider}
                  {c.status !== "ok" && <span className="warn"> · {t("settings.connectBroken")}</span>}
                </span>
                {ready.some((p) => p.provider === c.provider) && (
                  <button
                    type="button"
                    className="ds-btn ds-btn--link ds-btn--inline"
                    disabled={busy}
                    onClick={() => start(c.provider, c.id)}
                  >
                    {t("settings.reconnect")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {/* only what can be connected now: setting up a platform is the dashboard's, not for who connects here */}
        {ready.length > 0 && (
          <>
            <h3>{t("settings.connectNew")}</h3>
            <div className="connect-new">
              {ready.map((p) => (
                <button
                  type="button"
                  className="ds-btn ds-btn--secondary ds-btn--icon-only ds-btn--lg"
                  key={p.provider}
                  disabled={busy}
                  aria-label={t("settings.connect", { label: platformName(p.platform) })}
                  title={t("settings.connect", { label: platformName(p.platform) })}
                  onClick={() => start(p.provider)}
                >
                  {platformIcon(p.platform) ?? ICON.plus}
                </button>
              ))}
            </div>
          </>
        )}
        {msg && (
          <p className={`ds-alert small ${msg.ok ? "ds-alert--ok" : "ds-alert--danger"}`} role="status">
            <span>{msg.text}</span>
          </p>
        )}
      </div>
    </div>
  );
}

/** The person's theme, shared with the dashboard: it changes the app at once and is saved for every device. */
function ThemeCard({ me }: { me: Me }) {
  const [pick, setPick] = useState<ThemeChoice>(() =>
    me.you?.theme === "light" || me.you?.theme === "dark" ? me.you.theme : "system",
  );
  const [error, setError] = useState<string | null>(null);
  const choose = (v: ThemeChoice) => {
    setPick(applyTheme(v));
    setError(null);
    api("me/theme", { theme: v }).catch((e: Error) => setError(e.message));
  };
  return (
    <div className="ds-card">
      <div className="ds-card__body">
        <h2>{t("settings.theme")}</h2>
        <p className="muted small">{t("settings.themeNote")}</p>
        <select
          className="ds-control ds-control--select"
          value={pick}
          onChange={(e) => choose(e.target.value as ThemeChoice)}
          aria-label={t("settings.theme")}
        >
          <option value="system">{t("settings.themeSystem")}</option>
          <option value="light">{t("settings.themeLight")}</option>
          <option value="dark">{t("settings.themeDark")}</option>
        </select>
        {error && (
          <p className="ds-alert small ds-alert--danger" role="alert">
            <span>{error}</span>
          </p>
        )}
      </div>
    </div>
  );
}

/** The workspace's reusable texts (core/snippets.ts): add, change and delete; they are copied in where inserted. */
export function SnippetsCard() {
  const { data, reload } = useLoad<SnippetsAnswer>("snippets");
  const [id, setId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [account, setAccount] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const clear = () => {
    setId(null);
    setName("");
    setText("");
    setAccount("");
  };
  const save = () => {
    setBusy(true);
    return api("snippets", { ...(id ? { id } : {}), name, text, account: account || null })
      .then(() => {
        setErr(null);
        clear();
        reload();
      })
      .catch((e: Error) => setErr(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <div className="ds-card">
      <div className="ds-card__body">
        <h2>{t("snippets.title")}</h2>
        <p className="muted small">{t("snippets.note")}</p>
        {data.snippets.length === 0 ? (
          <p className="muted small">{t("snippets.none")}</p>
        ) : (
          <ul className="small">
            {data.snippets.map((s) => (
              <li key={s.id}>
                <strong>{s.name}</strong> <span className="muted">{s.account ?? t("snippets.allAccounts")}</span>
                <div className="muted">{s.text.length > 80 ? `${s.text.slice(0, 80)}…` : s.text}</div>
                <div className="row">
                  <button
                    className="ds-btn ds-btn--secondary ds-btn--lg"
                    disabled={busy}
                    onClick={() => {
                      setId(s.id);
                      setName(s.name);
                      setText(s.text);
                      setAccount(s.account ?? "");
                    }}
                  >
                    {t("snippets.edit")}
                  </button>
                  <ConfirmButton
                    label={t("snippets.delete")}
                    confirm={t("snippets.deleteConfirm")}
                    detail={t("snippets.deleteDetail")}
                    onConfirm={() =>
                      api(`snippets/${s.id}`, undefined, "DELETE")
                        .then(() => {
                          setErr(null);
                          if (id === s.id) clear();
                          reload();
                        })
                        .catch((e: Error) => setErr(e.message))
                    }
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
        <label>
          {t("snippets.name")}
          <input className="ds-control" value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          {t("snippets.account")}
          <select
            className="ds-control ds-control--select"
            value={account}
            disabled={busy}
            onChange={(e) => setAccount(e.target.value)}
          >
            <option value="">{t("snippets.allAccounts")}</option>
            {data.accounts.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("snippets.text")}
          <textarea
            className="ds-control ds-control--area"
            rows={3}
            value={text}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {err && (
          <p className="ds-alert small ds-alert--danger" role="alert">
            <span>{err}</span>
          </p>
        )}
        <div className="row">
          {id && (
            <button className="ds-btn ds-btn--secondary ds-btn--lg" disabled={busy} onClick={clear}>
              {t("common.cancel")}
            </button>
          )}
          <button className="ds-btn ds-btn--primary ds-btn--lg" disabled={busy} onClick={save}>
            {t("snippets.save")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** The zone the app shows and takes times in: the user's own or the workspace's. Plans are stored in UTC, so changing
 *  it moves nothing; the app reloads to show every time in the new zone. */
function TimeZoneCard({ me }: { me: Me }) {
  const zones = useMemo((): string[] => {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return [] as string[];
    }
  }, []);
  const current = me.timezone ?? "UTC";
  const ws = me.workspaceTimezone ?? current;
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [pick, setPick] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const save = (tz: string | null) =>
    api("me/timezone", { timezone: tz })
      .then(() => location.reload())
      .catch((e: Error) => setError(e.message));
  return (
    <div className="ds-card">
      <div className="ds-card__body">
        <h2>{t("settings.zone")}</h2>
        <p className="muted small">
          {t("settings.zoneShown")} <strong>{current}</strong>
          {current === ws ? ` ${t("settings.zoneWorkspace")}` : ""}. {t("settings.zoneNote")}
        </p>
        <div className="row">
          <select
            className="ds-control ds-control--select"
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            aria-label={t("settings.zone")}
          >
            {(zones.includes(pick) ? zones : [pick, ...zones]).map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
          <button
            className="ds-btn ds-btn--secondary ds-btn--lg"
            type="button"
            onClick={() => save(pick)}
            disabled={pick === current}
          >
            {t("settings.zoneUse")}
          </button>
        </div>
        <div className="row">
          {device && device !== current && (
            <button className="ds-btn ds-btn--secondary ds-btn--lg" type="button" onClick={() => save(device)}>
              {t("settings.zoneDevice", { zone: device })}
            </button>
          )}
          {current !== ws && (
            <button className="ds-btn ds-btn--secondary ds-btn--lg" type="button" onClick={() => save(null)}>
              {t("settings.zoneBack", { zone: ws })}
            </button>
          )}
        </div>
        {error && (
          <p className="ds-alert small ds-alert--danger" role="status">
            <span>{error}</span>
          </p>
        )}
      </div>
    </div>
  );
}

const GROUP_TEXT: Record<NoteGroup, [Key, Key]> = {
  needs_you: ["notify.needs_you", "notify.needs_youNote"],
  problems: ["notify.problems", "notify.problemsNote"],
  published: ["notify.published", "notify.publishedNote"],
  inbox: ["notify.inbox", "notify.inboxNote"],
  digest: ["notify.digest", "notify.digestNote"],
};

/** The person's five notification groups in this workspace (core/notify-prefs.ts), under the device's own switch:
 *  what this workspace sends to their devices. Someone who isn't a member here (an instance admin visiting) gets
 *  nothing from it, and the server says so instead of the switches. */
function NotifyGroups({ me }: { me: Me }) {
  const [prefs, setPrefs] = useState<NotifyPrefs | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<NoteGroup | null>(null);
  useEffect(() => {
    notifyPrefs()
      .then(setPrefs)
      .catch((e: Error) => setErr(e.message));
  }, []);
  const set = (grp: NoteGroup, enabled: boolean) => {
    setBusy(grp);
    setErr(null);
    setNotifyPref(grp, enabled)
      .then(setPrefs)
      .catch((e: Error) => setErr(e.message))
      .finally(() => setBusy(null));
  };
  return (
    <div className="groups">
      <h3>{t("settings.groups", { name: me.workspace?.name ?? "" })}</h3>
      {prefs?.groups.map(({ grp, enabled, isDefault }) => (
        <div key={grp} className="group">
          <Switch on={enabled} disabled={busy !== null} onChange={(on) => set(grp, on)} label={t(GROUP_TEXT[grp][0])} />
          <p className="muted small">
            {t(GROUP_TEXT[grp][1])}
            {isDefault && ` · ${t("settings.groupDefault")}`}
          </p>
        </div>
      ))}
      {!prefs && !err && <p className="muted small">{t("common.loading")}</p>}
      {err && (
        <p className={`ds-alert small ${prefs ? "ds-alert--danger" : ""}`} role="status">
          <span>{err}</span>
        </p>
      )}
      {(me.workspaces?.length ?? 0) > 1 && <p className="muted small">{t("settings.groupsOther")}</p>}
    </div>
  );
}

/** How to unblock notifications once the browser remembers "Block" (it won't ask again by itself). */
function unblockHelp(): string {
  const brave = "brave" in navigator;
  const installed = matchMedia("(display-mode: standalone)").matches;
  const steps = installed ? t("settings.unblockAndroid", { name: BRAND.name }) : t("settings.unblockBrowser");
  return t("settings.unblockHelp", { steps, brave: brave ? ` ${t("settings.unblockBrave")}` : "" });
}

/** Your name everywhere, and the name this workspace shows for you (empty clears either). Each field saves alone. */
export function YouCard({ me, onRefresh }: { me: Me; onRefresh: () => void }) {
  const you = me.you;
  const [name, setName] = useState(you?.name ?? "");
  const [shown, setShown] = useState(you?.displayName ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ field: string; text: string; ok: boolean } | null>(null);
  useEffect(() => {
    setName(you?.name ?? "");
    setShown(you?.displayName ?? "");
  }, [you?.name, you?.displayName]);
  if (!you) return null;
  const save = async (field: "name" | "display-name", value: string) => {
    setBusy(field);
    setMsg(null);
    try {
      await api(`me/${field}`, { name: value.trim() });
      setMsg({ field, text: t("you.saved"), ok: true });
      onRefresh();
    } catch (e) {
      setMsg({ field, text: (e as Error).message, ok: false });
    }
    setBusy(null);
  };
  const field = (id: "name" | "display-name", label: string, value: string, set: (v: string) => void, hint: string) => (
    <div className="form">
      <div className="row save-row">
        <label>
          {label}
          <input
            className="ds-control"
            value={value}
            maxLength={60}
            placeholder={hint}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save(id, value)}
          />
        </label>
        <button
          className="ds-btn ds-btn--secondary ds-btn--icon-only ds-btn--lg"
          type="button"
          disabled={busy !== null}
          aria-label={busy === id ? t("common.saving") : t("you.save", { field: label })}
          title={t("you.save", { field: label })}
          onClick={() => save(id, value)}
        >
          {ICON.save}
        </button>
      </div>
      {msg?.field === id && (
        <p
          className={`ds-alert small ${msg.ok ? "ds-alert--ok" : "ds-alert--danger"}`}
          role={msg.ok ? "status" : "alert"}
        >
          <span>{msg.text}</span>
        </p>
      )}
    </div>
  );
  return (
    <div className="ds-card">
      <div className="ds-card__body">
        <h2>{t("you.title")}</h2>
        {field("name", t("you.name"), name, setName, "")}
        {field(
          "display-name",
          t("you.shownIn", { workspace: me.workspace?.name ?? "" }),
          shown,
          setShown,
          you.name ?? you.emailName ?? "",
        )}
      </div>
    </div>
  );
}

/** Leaving the workspace the app works in (the last admin is refused, and told so here). */
export function LeaveCard({ me, onLeft }: { me: Me; onLeft: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  if (!me.workspace) return null;
  const name = me.workspace.name;
  return (
    <div className="ds-card">
      <div className="ds-card__body">
        <ConfirmButton
          full
          label={t("settings.leaveLabel", { name })}
          confirm={t("settings.leaveConfirm", { name })}
          detail={t("settings.leaveDetail")}
          onConfirm={() =>
            api("session/leave", {})
              .then(() => {
                // the next workspace (or none) starts on Today, its cache gone
                cachePrune(true);
                location.hash = "#/";
                onLeft();
              })
              .catch((e: Error) => setErr(e.message))
          }
        />
        {err && (
          <p className="ds-alert small ds-alert--danger" role="status">
            <span>{err}</span>
          </p>
        )}
      </div>
    </div>
  );
}

export function SettingsPage({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const { status, refresh } = useShared();
  const [msg, setMsg] = useState<{ card: string; text: string; ok: boolean } | null>(null);
  const [pushOn, setPushOn] = useState<boolean | null>(null);
  useEffect(() => {
    if (!("PushManager" in window) || !("Notification" in window)) {
      setPushOn(false);
      return;
    }
    if (Notification.permission !== "granted") {
      setPushOn(false);
      return;
    }
    navigator.serviceWorker
      ?.getRegistration()
      .then((r) => r?.pushManager.getSubscription())
      .then((sub) => setPushOn(!!sub))
      .catch(() => setPushOn(false));
  }, []);
  const say = (card: string, p: Promise<unknown>, ok: string) =>
    p
      .then(() => {
        setMsg({ card, text: ok, ok: true });
        refresh();
      })
      .catch((e: Error) => setMsg({ card, text: e.message, ok: false }));
  const note = (card: string) =>
    msg?.card === card && (
      <p className={`ds-alert small ${msg.ok ? "ds-alert--ok" : "ds-alert--danger"}`} role="status">
        <span>{msg.text}</span>
      </p>
    );
  const enablePush = async () => {
    try {
      if (!("PushManager" in window)) throw new Error(t("settings.pushUnsupported"));
      const perm = await Notification.requestPermission();
      if (perm === "default") throw new Error(t("settings.pushDismissed"));
      if (perm !== "granted") throw new Error(unblockHelp());
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64ToBytes(me.vapidPublicKey),
        }));
      await api("push/subscribe", {
        ...sub.toJSON(),
        device: navigator.userAgent.includes("Android") ? "Android" : "browser",
      });
      setPushOn(true);
      setMsg({ card: "push", text: t("settings.pushEnabled"), ok: true });
    } catch (e) {
      setMsg({ card: "push", text: (e as Error).message, ok: false });
    }
  };
  return (
    <section>
      <YouCard me={me} onRefresh={onSignOut} />
      <div className="ds-card">
        <div className="ds-card__body">
          <h2>{t("settings.publishing")}</h2>
          {status.data?.paused ? (
            <>
              <p className="small">{t("settings.pausedNote")}</p>
              <button
                className="ds-btn ds-btn--primary ds-btn--lg ds-btn--block"
                onClick={() =>
                  say(
                    "pub",
                    (async () => {
                      const o = await api<{ options: never; challengeId: string }>("resume/options", {});
                      const response = await startAuthentication({ optionsJSON: o.options });
                      await api("resume/verify", { challengeId: o.challengeId, response });
                    })(),
                    t("settings.resumed"),
                  )
                }
              >
                {t("settings.resumeWithPasskey")}
              </button>
            </>
          ) : (
            <>
              <p className="small muted">{t("settings.pauseNote")}</p>
              <ConfirmButton
                full
                label={t("settings.pauseLabel")}
                confirm={t("settings.pauseConfirm")}
                detail={t("settings.pauseDetail")}
                onConfirm={() => say("pub", api("pause", { reason: "paused from the app" }), t("settings.pausedNote"))}
              />
            </>
          )}
          {note("pub")}
        </div>
      </div>
      <div className="ds-card">
        <div className="ds-card__body">
          <div className="row">
            <h2>{t("settings.notifications")}</h2>
            {pushOn !== null && (
              <span className={badge(pushOn ? "ok" : "")}>{pushOn ? t("settings.pushOn") : t("settings.pushOff")}</span>
            )}
          </div>
          <p className="muted small">{t("settings.pushNote")}</p>
          <div className="row">
            {!pushOn && (
              <button className="ds-btn ds-btn--secondary ds-btn--lg" onClick={enablePush}>
                {t("settings.pushEnable")}
              </button>
            )}
            <button
              className="ds-btn ds-btn--secondary ds-btn--lg"
              onClick={() => say("push", api("push/test", {}), t("settings.pushTestSent"))}
            >
              {t("settings.pushTest")}
            </button>
          </div>
          {note("push")}
          <NotifyGroups me={me} />
        </div>
      </div>
      {me.connects && <ConnectCard />}
      <SnippetsCard />
      <TimeZoneCard me={me} />
      <ThemeCard me={me} />
      <MediaStoresCard />
      <VersionInfo me={me} />
      <LeaveCard me={me} onLeft={onSignOut} />
      <div className="ds-card">
        <div className="ds-card__body">
          <h2>{t("settings.thisDevice")}</h2>
          <button
            className="ds-btn ds-btn--secondary ds-btn--lg"
            onClick={() =>
              api("logout", {}).then(() => {
                cachePrune(true);
                onSignOut();
              })
            }
          >
            {t("settings.signOut")}
          </button>
        </div>
      </div>
    </section>
  );
}
