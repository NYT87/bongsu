// A preview link's page (#245): what a planned item looks like, read-only, for someone without an account, with a form
// for comments. Opened signed out; it has no approve, hold or edit controls (a link never approves).

import { useEffect, useState } from "react";
import { api, HttpError, type ShareComment, type SharePreview } from "./api";
import { BRAND, friendly } from "./common";
import { t } from "./i18n";

export function SharePage({ token }: { token: string }) {
  const [p, setP] = useState<SharePreview | null>(null);
  const [gone, setGone] = useState(false);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const path = `share/${encodeURIComponent(token)}`;
  useEffect(() => {
    api<SharePreview>(path)
      .then(setP)
      // only a 404 means the link is over: anything else may work on the next try
      .catch((e: Error) => (e instanceof HttpError && e.status === 404 ? setGone(true) : setMsg(friendly(e))));
  }, [path]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const { comment } = await api<{ comment: ShareComment }>(`${path}/comments`, { name, text });
      setP((cur) => cur && { ...cur, comments: [...cur.comments, comment] });
      setText("");
    } catch (err) {
      setMsg(friendly(err as Error));
    } finally {
      setBusy(false);
    }
  };
  // one alt text per line, as the item page reads them
  const alts = (p?.alt ?? "")
    .split("\n")
    .map((l) => l.replace(/^\s*\d{1,2}\t/, "").trim())
    .filter(Boolean);
  return (
    <main>
      <h1 className="brand-title">{BRAND.name}</h1>
      {gone ? (
        <>
          <h2>{t("share.gone")}</h2>
          <p className="muted">{t("share.goneDetail")}</p>
        </>
      ) : !p ? (
        msg ? (
          <p className="ds-alert ds-alert--danger small">{msg}</p>
        ) : (
          <p className="muted">{t("common.loading")}</p>
        )
      ) : (
        <>
          <h2>{p.title ?? p.label}</h2>
          <p className="muted small">
            {p.label} · {p.account}
            {p.due && ` · ${p.due} ${p.zone}`}
          </p>
          {p.media.map(
            (m, k) =>
              !m.url ? null : m.mime.startsWith("video/") ? (
                // biome-ignore lint/a11y/useMediaCaption: the owner's own video, shown as planned
                <video key={m.url} src={m.url} controls style={{ maxWidth: "100%" }} />
              ) : m.mime.startsWith("image/") ? (
                <img key={m.url} src={m.url} alt={alts[k] ?? p.label} style={{ maxWidth: "100%" }} />
              ) : null, // subtitle files and the like have nothing to show
          )}
          {p.youtube?.title && (
            <>
              <h3>{t("yt.title")}</h3>
              <pre className="text">{p.youtube.title}</pre>
            </>
          )}
          <h3>{p.youtube ? t("yt.description") : t("item.caption")}</h3>
          <pre className="text">{p.caption || t("item.none")}</pre>
          {p.comment && (
            <>
              <h3>{t("item.selfComment")}</h3>
              <pre className="text">{p.comment}</pre>
            </>
          )}
          {p.comment2 && (
            <>
              <h3>{t("item.secondComment")}</h3>
              <pre className="text">{p.comment2}</pre>
            </>
          )}
          <h3>{t("share.comments")}</h3>
          {p.comments.length === 0 && <p className="muted small">{t("share.noComments")}</p>}
          <ul>
            {p.comments.map((c) => (
              <li key={c.id}>
                <strong>{c.name ?? t("share.someone")}</strong>: <span>{c.text}</span>
              </li>
            ))}
          </ul>
          <form onSubmit={send}>
            <input
              className="ds-control"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("share.name")}
              aria-label={t("share.name")}
              autoComplete="name"
            />
            <textarea
              className="ds-control"
              value={text}
              maxLength={2000}
              required
              onChange={(e) => setText(e.target.value)}
              placeholder={t("share.comment")}
              aria-label={t("share.comment")}
            />
            <button type="submit" className="ds-btn ds-btn--primary" disabled={busy || !text.trim()}>
              {t("share.send")}
            </button>
            {msg && <p className="ds-alert ds-alert--danger small">{msg}</p>}
          </form>
          <p className="muted small">{t("share.expires", { when: p.expires })}</p>
        </>
      )}
    </main>
  );
}
