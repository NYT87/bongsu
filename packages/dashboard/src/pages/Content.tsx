// Content: the workspace's posts, read-only, opening on all of them. Each row opens in the app, where the
// texts are edited and approved. The filters live in the address, so a view can be bookmarked or shared.

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { Card, Field, Loading, Page, Pill } from "../ui";
import type { Props } from "./common";

interface Row {
  key: string;
  account: string;
  platform: string;
  label: string;
  title: string;
  due: string | null;
  status: string;
  href: string;
}
interface Answer {
  rows: Row[];
  next: string | null;
}

const SHOW: [string, string][] = [
  ["all", "All content"],
  ["next", "Next to be posted"],
  ["approval", "Needs approval"],
  ["held", "On hold"],
  ["missed", "Missed"],
  ["failed", "Failed"],
  ["posted", "Posted"],
  ["drafts", "Drafts"],
];
/** A status as a word and a pill tone (the Pill's own keys: ok, waiting, broken). */
const STATUS: Record<string, [string, string]> = {
  posted: ["Posted", "ok"],
  approved: ["Approved", "ok"],
  needs_approval: ["Needs approval", "waiting"],
  held: ["On hold", "waiting"],
  missed: ["Missed", "broken"],
  failed: ["Failed", "broken"],
  draft: ["Draft", "disabled"],
};

const EMPTY: Record<string, string> = {
  all: "Nothing planned or posted yet.",
  next: "Nothing next to be posted.",
  approval: "Nothing needs approval.",
  held: "Nothing on hold.",
  missed: "Nothing missed.",
  failed: "Nothing failed.",
  posted: "Nothing posted yet.",
  drafts: "No drafts.",
};

const param = (k: string) => new URLSearchParams(location.search).get(k) ?? "";

export function Content({ state }: Props) {
  const [show, setShow] = useState(() => param("show") || "all");
  const [account, setAccount] = useState(() => param("account"));
  const [platform, setPlatform] = useState(() => param("platform"));
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<{ id: string; platform: string; name: string }[]>([]);
  useEffect(() => {
    api<{ accounts: { id: string; platform: string; name: string }[] }>("accounts")
      .then((r) => setAccounts(r.accounts))
      .catch(() => {});
  }, []);

  const filters = () => new URLSearchParams({ show, ...(account && { account }), ...(platform && { platform }) });
  // only the newest request may answer: a slow earlier one (another filter, an older page) is dropped
  const latest = useRef(0);
  const load = useCallback(
    (cursor?: string) => {
      const mine = ++latest.current;
      const q = filters();
      if (cursor) q.set("cursor", cursor);
      return api<Answer>(`content?${q}`)
        .then((r) => {
          if (mine !== latest.current) return;
          setAnswer((old) => (cursor && old ? { rows: [...old.rows, ...r.rows], next: r.next } : r));
          setError(null);
        })
        .catch((e: Error) => mine === latest.current && setError(e.message));
    },
    [show, account, platform],
  );
  useEffect(() => {
    setAnswer(null);
    setError(null);
    load();
    history.replaceState(null, "", `${location.pathname}?${filters()}`);
    // biome-ignore lint/correctness/useExhaustiveDependencies: filters follows the same three values as load
  }, [load]);

  const platforms = [...new Set(accounts.map((a) => a.platform))];
  const select = (label: string, value: string, set: (v: string) => void, options: [string, string][]) => (
    <Field label={label}>
      {(p) => (
        <select className="ds-control ds-control--select" {...p} value={value} onChange={(e) => set(e.target.value)}>
          {options.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      )}
    </Field>
  );

  return (
    <Page
      title="Content"
      intro="Everything the workspace has planned or posted. Open one in the app to edit or approve it."
    >
      <Card>
        <div className="ds-toolbar table-bar">
          {select("Show", show, setShow, SHOW)}
          {select("Account", account, setAccount, [
            ["", "All accounts"],
            ...accounts.map((a): [string, string] => [a.id, a.name]),
          ])}
          {select("Platform", platform, setPlatform, [
            ["", "All platforms"],
            ...platforms.map((p): [string, string] => [p, p]),
          ])}
        </div>
        {!answer ? (
          <Loading error={error} retry={() => load()} />
        ) : answer.rows.length === 0 ? (
          <p className="empty">
            {EMPTY[show] ?? "Nothing here."} Plan posts in the{" "}
            {/* the same address as core/notify.ts withWorkspace's */}
            <a href={`/?w=${encodeURIComponent(state.workspace?.id ?? "")}`}>Creator view</a>.
          </p>
        ) : (
          <>
            <div className="ds-table-wrap">
              <table className="ds-table ds-table--wrap ds-table--stack">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Account</th>
                    <th>Type</th>
                    <th>Title</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {answer.rows.map((r) => (
                    <tr key={r.key}>
                      <td data-label="When" className="small nowrap">
                        {r.due ?? "No date"}
                      </td>
                      <td data-label="Account">{r.account}</td>
                      <td data-label="Type">{r.label}</td>
                      <td data-label="Title">
                        <a href={r.href}>{r.title}</a>
                      </td>
                      <td data-label="Status">
                        <Pill status={STATUS[r.status]?.[1] ?? ""} label={STATUS[r.status]?.[0] ?? r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {error && (
              <p className="error" role="alert">
                {error}{" "}
                <button
                  className="ds-btn ds-btn--secondary ds-btn--md"
                  type="button"
                  onClick={() => load(answer.next ?? undefined)}
                >
                  Try again
                </button>
              </p>
            )}
            {answer.next && (
              <div className="actions">
                <button
                  className="ds-btn ds-btn--secondary ds-btn--md"
                  type="button"
                  onClick={() => load(answer.next ?? undefined)}
                >
                  Show more
                </button>
              </div>
            )}
          </>
        )}
      </Card>
    </Page>
  );
}
