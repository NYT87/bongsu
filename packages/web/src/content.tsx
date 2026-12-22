// The content screens, apart from the app's chrome (header, tabs, the workspace picker, its Settings): what they need
// set up for the person (zone, language, platforms, a cache of their workspace's), the lists they share, which page
// each `#/` route shows and its title, and the context the screens read.

import type { ReactNode } from "react";
import type { QueueItem } from "./api";
import { CalendarPage } from "./Calendar";
import { CommentsPage } from "./Comments";
import {
  type DraftsAnswer,
  dueDate,
  dueTime,
  keyTitle,
  type Me,
  MeCtx,
  needs,
  type PlatformInfo,
  type Shared,
  SharedCtx,
  type Status,
  setCacheScope,
  setLastList,
  setPlatforms,
  setZone,
  useLoad,
  type WaitingShort,
  zoneClock,
  zoneToday,
} from "./common";
import { DraftsPage } from "./Drafts";
import { ItemPage, type ItemView } from "./Item";
import { setLocale, t } from "./i18n";
import { QueuePage } from "./Queue";
import { ChannelPage, StatsPage } from "./Stats";
import { TodayPage } from "./Today";
import { CommentPage, VideoPage } from "./Video";

/** Sets the screens up for the person: their zone and language, the workspace's platforms, and a cache scoped to the
 *  workspace. */
export function applyContent(me: Me, platforms: PlatformInfo[]) {
  setZone(me.timezone);
  setLocale(me.locale);
  setPlatforms(platforms);
  setCacheScope(me.workspace?.id ?? "");
}

/** The lists every screen shares: the status, the week's queue (what needs you, what's overdue, what's held), the
 *  drafts and the unseen comments. */
export function useSharedState(): Shared {
  const status = useLoad<Status>("status");
  const queue = useLoad<{ items: QueueItem[] }>("queue?days=7");
  const drafts = useLoad<DraftsAnswer>("drafts");
  const items = queue.data?.items ?? [];
  const today = zoneToday();
  const now = `${today} ${zoneClock(Date.now())}`;
  // Overdue: its time has passed (today included) and it hasn't gone out; held items are listed on their own.
  const overdue = items.filter((i) => {
    const d = dueDate(i.due);
    return !i.hold && !!d && `${d} ${dueTime(i.due) ?? "23:59"}` < now;
  });
  const attention = items.filter((i) => needs(i) && !overdue.includes(i));
  const held = items.filter((i) => i.hold);
  const shorts = useLoad<{ comments: WaitingShort[] }>("shorts/waiting");
  const unseen = useLoad<{ n: number }>("comments/unseen");
  const refresh = () => {
    status.reload();
    queue.reload();
    drafts.reload();
    shorts.reload();
    unseen.reload();
  };
  return { shorts: shorts.data?.comments ?? [], status, attention, overdue, held, queue, drafts, unseen, refresh };
}

/** The open item's display name, once its page has loaded it (the title otherwise comes from its key). */
export type Named = { key: string; title: string | null } | null;

/** The page and title for a route (the hash without its `#`), or null when it isn't a content route (`/settings`, the
 *  app's own). An unknown route is Today. Also notes the last list, where an item's or a video's page goes back to. */
export function contentRoute(
  route: string,
  named: Named,
  onTitle: (named: { key: string; title: string | null }) => void,
): { page: ReactNode; title: string } | null {
  if (route.startsWith("/settings")) return null;
  const onItem = route.startsWith("/item/");
  const onVideo = route.startsWith("/video/");
  if (!onItem && !onVideo && !route.startsWith("/setup") && !route.startsWith("/stats/"))
    setLastList(`#${route || "/"}`);
  if (onItem) {
    // #/item/<key>, or with the view it opens: #/item/<key>/results, #/item/<key>/post
    const m = /^\/item\/(.+?)(?:\/(results|post))?$/.exec(route);
    const key = m ? decodeURIComponent(m[1]) : "";
    if (key.startsWith("comment:"))
      return { page: <CommentPage key={key} video={key.slice("comment:".length)} />, title: t("comment.title") };
    return {
      page: <ItemPage keyId={key} view={m?.[2] as ItemView | undefined} onTitle={(title) => onTitle({ key, title })} />,
      title: named?.key === key && named.title ? named.title : keyTitle(key),
    };
  }
  if (onVideo) return { page: <VideoPage route={route} />, title: t("title.video") };
  if (route.startsWith("/calendar")) return { page: <CalendarPage />, title: t("tabs.calendar") };
  if (route.startsWith("/queue")) return { page: <QueuePage days={60} filters />, title: t("tabs.queue") };
  if (route.startsWith("/drafts")) return { page: <DraftsPage />, title: t("tabs.drafts") };
  if (route.startsWith("/stats/")) return { page: <ChannelPage route={route} />, title: t("title.channel") };
  if (route.startsWith("/stats")) return { page: <StatsPage />, title: t("tabs.stats") };
  if (route.startsWith("/comments")) return { page: <CommentsPage />, title: t("header.comments") };
  return { page: <TodayPage />, title: t("tabs.today") };
}

/** The person and the shared lists, for the screens below. */
export function ContentProviders({ me, shared, children }: { me: Me; shared: Shared; children: ReactNode }) {
  return (
    <MeCtx.Provider value={me}>
      <SharedCtx.Provider value={shared}>{children}</SharedCtx.Provider>
    </MeCtx.Provider>
  );
}
