// The dashboard's building blocks (DESIGN.md, Components).
import { createContext, type ReactNode, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { api } from "./api";

/** Loads one /admin-api resource; `reload` fetches it again. */
export function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    api<T>(path)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [path]);
  useEffect(reload, [reload]);
  return { data, error, reload };
}

export function Page({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Bongsu dashboard`;
  }, [title]);
  return (
    <>
      <div className="page-head">
        <h1 tabIndex={-1}>{title}</h1>
        {intro && <p className="muted">{intro}</p>}
      </div>
      {children}
    </>
  );
}

export function Card({
  id,
  title,
  actions,
  children,
}: {
  id?: string;
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="ds-card" id={id}>
      {(title || actions) && (
        <div className="ds-card__head">
          {title && <h2 className="ds-card__title">{title}</h2>}
          {actions && <div className="ds-card__actions">{actions}</div>}
        </div>
      )}
      <div className="ds-card__body">{children}</div>
    </section>
  );
}

/** "Loading…", then after 8 s a word that it's slow (with Try again), so a slow Worker isn't a blank wait. */
export function Loading({ error, retry }: { error?: string | null; retry?: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, []);
  if (error)
    return (
      <p className="error" role="alert">
        {error}{" "}
        {retry && (
          <button type="button" className="ds-btn ds-btn--link ds-btn--inline" onClick={retry}>
            Try again
          </button>
        )}
      </p>
    );
  if (slow)
    return (
      <p className="muted" role="status">
        Still loading: the server is slow to answer.{" "}
        {retry && (
          <button type="button" className="ds-btn ds-btn--link ds-btn--inline" onClick={retry}>
            Try again
          </button>
        )}
      </p>
    );
  return <p className="muted">Loading…</p>;
}

const TONE: Record<string, string> = {
  ok: "ok",
  active: "ok",
  connected: "ok",
  expiring: "warn",
  waiting: "warn",
  public: "ok",
  scheduled: "warn",
  broken: "danger",
  revoked: "danger",
  disabled: "",
};
const WORD: Record<string, string> = { ok: "Connected" };
/** A status as a word in a pill (never colour alone): "Connected", "Expiring", "Broken"… */
export const Pill = ({ status, label }: { status: string; label?: string }) => (
  <span className={TONE[status] ? `ds-badge ds-badge--${TONE[status]}` : "ds-badge"}>
    {label ?? WORD[status] ?? status.charAt(0).toUpperCase() + status.slice(1)}
  </span>
);

/** The mark and the name: above the signed-out cards and in the guides' header. */
export const Brand = ({ href }: { href?: string }) => {
  const inner = (
    <>
      <span className="ds-brand__mark">
        <img src="/favicon.svg" width={32} height={32} alt="" />
      </span>
      <span className="ds-brand__name">Bongsu</span>
    </>
  );
  return href ? (
    <a className="ds-brand" href={href}>
      {inner}
    </a>
  ) : (
    <div className="ds-brand">{inner}</div>
  );
};

/** A labelled form field with its help text and error (wired with aria-describedby). */
export function Field({
  label,
  help,
  error,
  children,
}: {
  label: string;
  help?: ReactNode;
  error?: string | null;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode;
}) {
  const id = useId();
  const describedBy = [help ? `${id}-help` : "", error ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="ds-field">
      <label className="ds-field__label" htmlFor={id}>
        {label}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {help && (
        <p className="ds-field__hint" id={`${id}-help`}>
          {help}
        </p>
      )}
      {error && (
        <p className="ds-field__error" id={`${id}-err`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** A secret shown once (an agent key, recovery codes): copy it, then Done; closing without copying asks first.
 *  `popup` shows it in a dialog over the page, `note` a line under it there. */
export function SecretOnce({
  title,
  value,
  lines,
  popup,
  note,
  onDone,
}: {
  title: string;
  value?: string;
  lines?: string[];
  popup?: boolean;
  note?: string;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const text = value ?? (lines ?? []).join("\n");
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
  };
  const done = () => {
    if (!copied && !window.confirm("You haven't copied it. It won't be shown again: close anyway?")) return;
    onDone();
  };
  const secret = (
    <>
      <p className="muted small">This won't be shown again: keep it somewhere safe.</p>
      {value && <code className="mono">{value}</code>}
      {lines && (
        <div className="codes mono">
          {lines.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
      )}
    </>
  );
  const buttons = (
    <>
      <button className="ds-btn ds-btn--secondary ds-btn--md" type="button" onClick={copy}>
        {copied ? "Copied" : "Copy"}
      </button>
      {lines && (
        <a
          className="ds-btn ds-btn--secondary ds-btn--md"
          download="bongsu-recovery-codes.txt"
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}
          onClick={() => setCopied(true)}
        >
          Download
        </a>
      )}
      <button type="button" className="ds-btn ds-btn--primary ds-btn--md" onClick={done}>
        Done
      </button>
      <span className="ds-sr-only" aria-live="polite">
        {copied ? "Copied to the clipboard" : ""}
      </span>
    </>
  );
  if (popup)
    return (
      <dialog
        ref={ref}
        className="ds-modal ds-modal--sm"
        aria-labelledby={titleId}
        // Escape asks like Done. Stopped at the key: browsers let a second Escape past a cancelled `cancel` event.
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          done();
        }}
        onCancel={(e) => {
          e.preventDefault();
          done();
        }}
        onClose={onDone}
      >
        <div className="ds-modal__panel">
          <h2 className="ds-modal__title" id={titleId}>
            {title}
          </h2>
          <div className="ds-modal__body secret-popup">
            {secret}
            {note && <p className="muted small">{note}</p>}
          </div>
          <div className="ds-modal__foot">{buttons}</div>
        </div>
      </dialog>
    );
  return (
    <div className="secret" role="region" aria-label={title}>
      <h2>{title}</h2>
      {secret}
      <div className="row">{buttons}</div>
    </div>
  );
}

/** A confirmation for anything destructive, naming what it does; the button repeats the verb. */
export function useConfirm() {
  const ref = useRef<HTMLDialogElement>(null);
  const [ask, setAsk] = useState<{ title: string; detail: string; verb: string; run: () => Promise<void> } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (ask) ref.current?.showModal();
    else ref.current?.close();
  }, [ask]);
  const dialog = (
    <dialog ref={ref} className="ds-modal ds-modal--sm" onClose={() => setAsk(null)} aria-labelledby="confirm-title">
      {ask && (
        <div className="ds-modal__panel">
          <h2 className="ds-modal__title" id="confirm-title">
            {ask.title}
          </h2>
          <div className="ds-modal__body">
            <p className="muted">{ask.detail}</p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </div>
          <div className="ds-modal__foot">
            <button className="ds-btn ds-btn--secondary ds-btn--md" type="button" onClick={() => setAsk(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="ds-btn ds-btn--danger ds-btn--md"
              aria-disabled={busy}
              onClick={async () => {
                if (busy) return;
                setBusy(true);
                setError(null);
                try {
                  await ask.run();
                  setAsk(null);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {ask.verb}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
  return { confirm: setAsk, dialog };
}

/** A QR code for a link, on a white tile (the QR library loads only here). */
export function QrCode({ text, label }: { text: string; label: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    import("qrcode-generator").then(({ default: qrcode }) => {
      const qr = qrcode(0, "M");
      qr.addData(text);
      qr.make();
      if (live) setSvg(qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }));
    });
    return () => {
      live = false;
    };
  }, [text]);
  return (
    <div className="qr" role="img" aria-label={label}>
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: the SVG comes from the QR library, made from our own link */}
      {svg ? <div dangerouslySetInnerHTML={{ __html: svg }} /> : <div style={{ width: 200, height: 200 }} />}
    </div>
  );
}

// ---- Toasts: a short message in the top-right corner that goes away by itself (a result, not a state to keep).

interface Toast {
  id: number;
  ok: boolean;
  text: string;
}
const ToastContext = createContext<(t: Omit<Toast, "id">) => void>(() => {});
/** Shows a toast: a success for 6 s, a failure for 12 s (both stay while hovered or focused; × closes them). */
export const useToast = () => useContext(ToastContext);

let nextToast = 0;
export function Toasts({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback((t: Omit<Toast, "id">) => setToasts((all) => [...all, { ...t, id: ++nextToast }]), []);
  const close = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="ds-toast-region ds-toast-region--top">
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onClose={close} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onClose }: { toast: Toast; onClose: (id: number) => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const t = setTimeout(() => onClose(toast.id), toast.ok ? 6000 : 12000);
    return () => clearTimeout(t);
  }, [held, toast, onClose]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it has a role (status or alert); hover and focus only pause it
    <div
      className={`ds-toast ${toast.ok ? "ds-toast--ok" : "ds-toast--danger"}`}
      role={toast.ok ? "status" : "alert"}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <p className="ds-toast__text">{toast.text}</p>
      <button
        type="button"
        className="ds-btn ds-btn--ghost ds-btn--icon-only ds-btn--sm"
        aria-label="Dismiss"
        onClick={() => onClose(toast.id)}
      >
        ×
      </button>
    </div>
  );
}
