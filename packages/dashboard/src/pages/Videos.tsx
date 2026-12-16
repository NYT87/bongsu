// Videos: a channel's scheduled YouTube videos and their release dates.

import { useState } from "react";
import { api, withFreshCheck } from "../api";
import { folded } from "../Switcher";
import { Card, Field, Loading, Page, Pill, useLoad, useToast } from "../ui";
import { errorText, type Props } from "./common";

// ---- Videos

interface VideoRow {
  id: string;
  title: string;
  short: boolean;
  status: "public" | "scheduled" | "private" | "unlisted";
  /** On the caller's clock, to show; `when_at` is the same time in UTC, to sort by. */
  when: string | null;
  when_at: string | null;
  url: string;
}

interface VideoList {
  /** `older`: YouTube has videos of the channel older than the ones listed. */
  channels: { id: string; name: string; videos: VideoRow[]; older: boolean }[];
  warnings: string[];
}

const KINDS = ["Video", "Short"] as const;
const STATES: [VideoRow["status"], string][] = [
  ["public", "Public"],
  ["scheduled", "Scheduled"],
  ["unlisted", "Unlisted"],
  ["private", "Private"],
];
const kindOf = (v: VideoRow) => (v.short ? "Short" : "Video");

/** By release time; a video without one goes last either way. */
const byWhen = (newest: boolean) => (a: VideoRow, b: VideoRow) => {
  if (!a.when_at || !b.when_at) return Number(!a.when_at) - Number(!b.when_at);
  return a.when_at.localeCompare(b.when_at) * (newest ? -1 : 1);
};

/** How far back the list goes: the search and the filters only see these. */
const since = (videos: VideoRow[]) => {
  const oldest = videos.filter((v) => v.when).sort(byWhen(false))[0]?.when;
  return oldest ? `Listed back to ${oldest.slice(0, 10)}.` : "";
};

export function Videos(_: Props) {
  const toast = useToast();
  const [path, setPath] = useState("videos");
  const { data, error, reload } = useLoad<VideoList>(path);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [newest, setNewest] = useState(true);
  const shown = (videos: VideoRow[]) =>
    videos
      .filter(
        (v) =>
          folded(v.title).includes(folded(query.trim())) &&
          (!kind || kindOf(v) === kind) &&
          (!status || v.status === status),
      )
      .sort(byWhen(newest));
  const [editing, setEditing] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // "Check YouTube now" reads past the hour's cache; the next plain load goes back to it
  const check = () => (path === "videos?refresh=1" ? reload() : setPath("videos?refresh=1"));
  const [loading, setLoading] = useState<string | null>(null);
  const loadOlder = async (id: string) => {
    setLoading(id);
    try {
      const r = await api<VideoList>(`videos?older=${encodeURIComponent(id)}`);
      for (const text of r.warnings) toast({ ok: false, text });
      // they are kept in the list now: a plain load shows them
      if (path === "videos") reload();
      else setPath("videos");
    } catch (e) {
      toast({ ok: false, text: errorText(e) });
    } finally {
      setLoading(null);
    }
  };
  const start = (v: VideoRow) => {
    setEditing(v.id);
    setErr(null);
    const [d, t] = (v.when ?? "").split(" ");
    setDate(d ?? "");
    setTime(t ?? "");
  };
  const save = async (v: VideoRow) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await withFreshCheck(() =>
        api<{ due: string }>(`videos/${encodeURIComponent(v.id)}/release`, { date, time }),
      );
      toast({ ok: true, text: `Moved to ${r.due}.` });
      setEditing(null);
      // a plain load again: it ends "Check YouTube now"'s read past the cache
      if (path === "videos") reload();
      else setPath("videos");
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page title="Videos" intro="Each YouTube channel's uploads. A scheduled video's release date can move from here.">
      {!data ? (
        <Loading error={error} retry={reload} />
      ) : (
        <>
          <div className="ds-toolbar videos-bar">
            {data.channels.length > 0 && (
              <>
                <div className="ds-toolbar__grow">
                  <Field label="Search by title">
                    {(p) => (
                      <input
                        className="ds-control"
                        {...p}
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    )}
                  </Field>
                </div>
                <Field label="Kind">
                  {(p) => (
                    <select
                      className="ds-control ds-control--select"
                      {...p}
                      value={kind}
                      onChange={(e) => setKind(e.target.value)}
                    >
                      <option value="">All kinds</option>
                      {KINDS.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="State">
                  {(p) => (
                    <select
                      className="ds-control ds-control--select"
                      {...p}
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      <option value="">All states</option>
                      {STATES.map(([v, label]) => (
                        <option key={v} value={v}>
                          {label}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              </>
            )}
            <div className="ds-toolbar__end">
              <button className="ds-btn ds-btn--secondary ds-btn--md" type="button" onClick={check}>
                Check YouTube now
              </button>
            </div>
          </div>
          {data.warnings.map((w) => (
            <p key={w} className="error" role="alert">
              {w}
            </p>
          ))}
          {data.channels.length === 0 && (
            <Card>
              <p className="empty">No YouTube channel connected yet.</p>
            </Card>
          )}
          {data.channels.map((ch) => (
            <Card key={ch.id} title={ch.name}>
              {ch.videos.length === 0 ? (
                <p className="empty">No uploads found.</p>
              ) : shown(ch.videos).length === 0 ? (
                <p className="empty">No videos match.</p>
              ) : (
                <div className="ds-table-wrap">
                  <table className="ds-table ds-table--wrap ds-table--stack">
                    <thead>
                      <tr>
                        <th>Title</th>
                        <th>Kind</th>
                        <th>State</th>
                        <th aria-sort={newest ? "descending" : "ascending"}>
                          <button type="button" className="ds-table__sort" onClick={() => setNewest(!newest)}>
                            Published
                          </button>
                        </th>
                        <th className="right">
                          <span className="ds-sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown(ch.videos).map((v) => (
                        <tr key={v.id}>
                          <td>
                            <a href={v.url} target="_blank" rel="noreferrer">
                              {v.title}
                            </a>
                          </td>
                          <td data-label="Kind">{kindOf(v)}</td>
                          <td data-label="State">
                            <Pill status={v.status} />
                          </td>
                          <td data-label="Published">{v.when ?? "—"}</td>
                          <td className="right">
                            {v.status !== "scheduled" ? null : editing === v.id ? (
                              <form
                                className="row"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  save(v);
                                }}
                              >
                                <Field label="Date">
                                  {(p) => (
                                    <input
                                      className="ds-control"
                                      {...p}
                                      type="date"
                                      required
                                      value={date}
                                      onChange={(e) => setDate(e.target.value)}
                                    />
                                  )}
                                </Field>
                                <Field label="Time">
                                  {(p) => (
                                    <input
                                      className="ds-control"
                                      {...p}
                                      type="time"
                                      required
                                      value={time}
                                      onChange={(e) => setTime(e.target.value)}
                                    />
                                  )}
                                </Field>
                                <button
                                  className="ds-btn ds-btn--primary ds-btn--md"
                                  type="submit"
                                  aria-disabled={busy}
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  className="ds-btn ds-btn--link ds-btn--sm"
                                  onClick={() => setEditing(null)}
                                >
                                  Cancel
                                </button>
                                {err && (
                                  <p className="error" role="alert">
                                    {err}
                                  </p>
                                )}
                              </form>
                            ) : (
                              <button type="button" className="ds-btn ds-btn--link ds-btn--sm" onClick={() => start(v)}>
                                Change date
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {ch.older && (
                <div className="row">
                  <button
                    type="button"
                    className="ds-btn ds-btn--secondary ds-btn--md"
                    disabled={loading !== null}
                    onClick={() => loadOlder(ch.id)}
                  >
                    {loading === ch.id ? "Loading…" : "Load older"}
                  </button>
                  <span className="muted">{since(ch.videos)}</span>
                </div>
              )}
            </Card>
          ))}
        </>
      )}
    </Page>
  );
}
