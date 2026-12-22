// The Queue tab: everything planned, by day, filtered by channel and group.

import { type ReactNode, useState } from "react";
import type { QueueItem } from "./api";
import { type CalEvent, EventRow, external } from "./Calendar";
import {
  type Channel,
  cap,
  channelLabel,
  Dot,
  dayName,
  dueDate,
  dueTime,
  EMPTY,
  ErrorNote,
  ICON,
  itemChannel,
  needs,
  nice,
  platformIcon,
  platformName,
  project,
  rowClass,
  SetupNote,
  Stale,
  useLoad,
  useNoAccounts,
  useShared,
  type WaitingShort,
  when,
  zoneLabel,
  zoneShift,
  zoneToday,
} from "./common";
import { dateLocale, t } from "./i18n";

// ---------------------------------------------------------------- rows (one look for every list of items)

/** A row's status: its border colour (green: approved / posted / public; amber: waiting on the owner; red: failed;
 *  none: neutral), with the word kept for screen readers. */
export type Tone = "ok" | "warn" | "bad" | "";

function queueStatus(i: QueueItem): { tone: Tone; word: string } {
  if (i.hold) return { tone: "warn", word: t("status.hold") };
  const n = needs(i);
  if (!n) return { tone: "ok", word: t("status.approved") };
  return { tone: "warn", word: n === "approve" ? t("status.notApproved") : t("status.reApprove") };
}

/** A row: channel dot and label, title, when, account; the border's colour is the status (no
 *  label on the row). The row opens the item in the app; a posted or public one also gets the platform's icon, which
 *  opens the real post or video (only the icon, not the row). */
export function Row({
  channel,
  title,
  time,
  account,
  extra,
  status,
  href,
  out,
}: {
  channel: Channel;
  title: string;
  time: string;
  account?: string;
  extra?: string;
  status: { tone: Tone; word: string };
  href?: string;
  out?: string;
}) {
  const body = (
    <>
      <div className="row">
        <strong className="clip">{title}</strong>
        <span className="vh">, {status.word}</span>
      </div>
      <div className="meta">
        <span className="when">{time}</span>
        <span className="muted">
          <Dot c={channel} />
          {channelLabel(channel)}
          {account ? ` · @${account}` : ""}
          {extra ? ` · ${extra}` : ""}
        </span>
      </div>
    </>
  );
  const where = platformName(channel.platform);
  return (
    <li className={rowClass(status.tone)} title={status.word}>
      {href ? (
        <a className="ds-list__link" href={href}>
          <div className="ds-list__main">{body}</div>
        </a>
      ) : (
        <div className="ds-list__main">{body}</div>
      )}
      {out && (
        <a
          className="out"
          href={out}
          target="_blank"
          rel="noopener"
          aria-label={t("row.openTitleOn", { title, where })}
          title={t("row.openOn", { where })}
        >
          {platformIcon(channel.platform) ?? ICON.external}
        </a>
      )}
    </li>
  );
}

/** A planned item's row. `timeOnly`: under its day's heading. */
const ItemRow = ({ i, timeOnly }: { i: QueueItem; timeOnly?: boolean }) => (
  <Row
    channel={itemChannel(i)}
    title={i.title || nice(i.name)}
    time={timeOnly && dueTime(i.due) ? `${dueTime(i.due)} ${zoneLabel()}` : when(i.due)}
    account={i.account}
    extra={project(i.folder)}
    status={queueStatus(i)}
    href={`#/item/${encodeURIComponent(i.key)}`}
  />
);

export function QueueList({ items, empty = EMPTY.scheduled }: { items: QueueItem[]; empty?: ReactNode }) {
  if (!items.length) return <p className="muted">{empty}</p>;
  return (
    <ul className="ds-list ds-list--cards">
      {items.map((i) => (
        <ItemRow key={i.key} i={i} />
      ))}
    </ul>
  );
}

/** The Shorts comments waiting for the owner, each opening its own page; nothing when there are none. */
export function ShortsList({ shorts }: { shorts: WaitingShort[] }) {
  if (!shorts.length) return null;
  return (
    <ul className="ds-list ds-list--cards">
      {shorts.map((s) => (
        <Row
          key={s.key}
          channel={{ platform: "youtube", format: "video", label: "Short" }}
          title={s.title || (s.label ? nice(s.label) : t("comments.ytShort"))}
          time={t("comment.title")}
          account={s.account}
          status={{ tone: "warn", word: t("status.notApproved") }}
          href={`#/item/${encodeURIComponent(s.key)}`}
        />
      ))}
    </ul>
  );
}

/** The queue and YouTube's scheduled videos, in order of time, in one group per day with the day as a heading. */
function DayGroups({ items, videos }: { items: QueueItem[]; videos: CalEvent[] }) {
  const rows = [
    ...items.map((i) => ({
      day: dueDate(i.due) ?? "none",
      time: dueTime(i.due) ?? "",
      row: <ItemRow key={i.key} i={i} timeOnly />,
    })),
    ...videos.map((e) => ({ day: e.date, time: e.time ?? "", row: <EventRow key={e.url} e={e} /> })),
  ].sort((a, b) => `${a.day} ${a.time}`.localeCompare(`${b.day} ${b.time}`));
  const by = new Map<string, ReactNode[]>();
  for (const r of rows) by.set(r.day, [...(by.get(r.day) ?? []), r.row]);
  return (
    <>
      {[...by].map(([d, list]) => (
        <section key={d} className="day-group">
          <h2 className="day-head">
            {d === "none" ? t("day.none") : dayName(d)}
            {d === zoneToday() || d === zoneShift(1) ? (
              <span className="muted">
                {" "}
                ·{" "}
                {new Date(`${d}T00:00:00Z`).toLocaleDateString(dateLocale(), {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                })}
              </span>
            ) : null}
          </h2>
          <ul className="ds-list ds-list--cards">{list}</ul>
        </section>
      ))}
    </>
  );
}

/** The plan's channel groups (the repo's channels/<name>/ folders) as the owner calls them. */
const CHANNEL_NAME: Record<string, string> = { main: "Main", vlogs: "Vlogs", demo_running: "@demo_running" };

export const remembered = (k: string) => {
  try {
    return localStorage.getItem(k) ?? "";
  } catch {
    return "";
  }
};

export const remember = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
};

export function QueuePage({ days }: { days: number }) {
  const noAccounts = useNoAccounts();
  // listed whatever the filter: they have no project to be found by
  const { shorts } = useShared();
  const [channel, setChannelRaw] = useState(remembered("queue.channel"));
  const [group, setGroupRaw] = useState(remembered("queue.group"));
  const [only, setOnlyRaw] = useState(remembered("queue.only"));
  const setChannel = (v: string) => {
    setChannelRaw(v);
    remember("queue.channel", v);
    setGroup("");
  };
  const setGroup = (v: string) => {
    setGroupRaw(v);
    remember("queue.group", v);
  };
  const setOnly = (v: string) => {
    setOnlyRaw(v);
    remember("queue.only", v);
  };
  // The server filters: only the chosen channel/group comes back.
  const qs = new URLSearchParams({
    days: String(days),
    ...(channel ? { channel } : {}),
    ...(group ? { group } : {}),
  }).toString();
  const { data, error, stale, at, reload } = useLoad<{ items: QueueItem[] }>(`queue?${qs}`, [qs]);
  const facets = useLoad<{
    channels: { channel: string; n: number }[];
    groups: { channel: string; group: string; n: number }[];
  }>(`queue/groups?days=${days}`);
  const groups = (facets.data?.groups ?? []).filter((g) => !channel || g.channel === channel);
  const all = data?.items ?? [];
  const waiting = all.filter((i) => needs(i));
  const shown = only === "needs" ? waiting : all;
  // Scheduled on YouTube itself, so not in the queue. They need no approval and have no project: only the whole list
  // has them.
  const day = useLoad<{ events: CalEvent[]; warnings: string[] }>(`day?date=${zoneToday()}&days=${days + 1}`, [
    zoneToday(),
    days,
  ]);
  const videos =
    channel || group ? [] : (day.data?.events ?? []).filter((e) => external(e) && e.status === "scheduled");
  const shownVideos = only === "needs" ? [] : videos;
  return (
    <section>
      <div className="segmented ds-seg ds-seg--block" role="group" aria-label={t("results.show")}>
        <button type="button" className="ds-seg__item" aria-pressed={only !== "needs"} onClick={() => setOnly("")}>
          {t("queue.all")} <span className="muted">{all.length + shorts.length + videos.length}</span>
        </button>
        <button type="button" className="ds-seg__item" aria-pressed={only === "needs"} onClick={() => setOnly("needs")}>
          {t("status.notApproved")} <span className="muted">{waiting.length + shorts.length}</span>
        </button>
      </div>
      {facets.data && (
        <div className="filters">
          <select
            className="ds-control ds-control--select"
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            aria-label={t("queue.channel")}
          >
            <option value="">{t("queue.allChannels")}</option>
            {facets.data.channels.map((c) => (
              <option key={c.channel} value={c.channel}>
                {CHANNEL_NAME[c.channel] ?? cap(c.channel)} ({c.n})
              </option>
            ))}
          </select>
          <select
            className="ds-control ds-control--select"
            value={groups.some((g) => g.group === group) ? group : ""}
            onChange={(e) => setGroup(e.target.value)}
            aria-label={t("queue.project")}
          >
            <option value="">{t("queue.allProjects")}</option>
            {groups.map((g) => (
              <option key={`${g.channel}/${g.group}`} value={g.group}>
                {project(g.group)} ({g.n})
              </option>
            ))}
          </select>
        </div>
      )}
      <p className="muted small">{t("queue.nextDays", { n: days, zone: zoneLabel() })}</p>
      {stale && <Stale msg={stale} at={at} onRetry={reload} />}
      {noAccounts ? (
        <SetupNote />
      ) : error ? (
        <ErrorNote msg={error} onRetry={reload} />
      ) : !data ? (
        <p className="muted">{t("common.loading")}</p>
      ) : (
        <>
          <ShortsList shorts={shorts} />
          {shown.length || shownVideos.length ? (
            <DayGroups items={shown} videos={shownVideos} />
          ) : shorts.length ? null : (
            <p className="muted">{only === "needs" ? t("queue.noneNeeds") : EMPTY.scheduled}</p>
          )}
        </>
      )}
      {day.data?.warnings.map((w) => (
        <p key={w} className="ds-alert ds-alert--warn small">
          <span>{w}</span>
        </p>
      ))}
    </section>
  );
}
