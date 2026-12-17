// What the scheduler asks of Instagram, whichever way an account is connected (docs/PLAN.md 2.3):
//   instagram-graph     the Instagram API with Instagram Login, called directly with the account's own token
//   instagram-composio  the same calls through a Composio connected account
// The tick, the comments inbox and the 24 h results only use this interface; instagramFor picks the implementation
// from the account's connection.
import { type Account, composioRef, connectionSecret } from "../accounts";
import type { Env } from "../env";
import { ComposioInstagram } from "./instagram-composio";
import { GraphInstagram, graphToken } from "./instagram-graph";

/** Instagram (or the way to it) refused a call. `locationRefused`: it refused the place a container was asked to
 *  carry, the one error after which the container is made again without it (any other one is retried as it is). */
export class InstagramError extends Error {
  constructor(
    message: string,
    readonly locationRefused = false,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** Whether a refusal of a call that carried a `location_id` is about that location ("Param location_id is not a valid
 *  location page ID"). Callers pass Graph's own English message, with the user-facing one beside it (which may be
 *  translated, and then simply doesn't match). */
export const refusesLocation = (params: { location_id?: unknown }, message: string): boolean =>
  !!params.location_id && /\blocation/i.test(message);

/** A media container, as Instagram's POST /<ig user>/media takes it. */
export interface ContainerParams {
  media_type?: "REELS" | "STORIES" | "CAROUSEL";
  image_url?: string;
  video_url?: string;
  caption?: string;
  location_id?: string;
  alt_text?: string;
  is_carousel_item?: boolean;
  children?: string[];
  share_to_feed?: boolean;
  thumb_offset?: number;
  /** A Trial Reel: shown to non-followers first. */
  trial_params?: { graduation_strategy: "MANUAL" | "SS_PERFORMANCE" };
}

export interface IgComment {
  id: string;
  text: string;
  username: string;
  timestamp: string;
}

/** One of the account's posts, as Instagram lists them. */
export interface IgMedia {
  id: string;
  media_type?: string; // IMAGE | VIDEO | CAROUSEL_ALBUM
  permalink?: string;
  timestamp?: string;
  caption?: string;
}
interface IgMediaPage {
  data?: IgMedia[];
  paging?: { cursors?: { after?: string }; next?: string };
}
export const IG_POSTS_PAGE = 100;
// shortcut: 300 posts a month at most; read more pages if an account ever posts more
const IG_POSTS_PAGES = 3;
const POST_FIELDS = "id,media_type,permalink,timestamp";

/** Every page of a listing. Instagram's reference gives captions to Facebook Login only: refused, it reads without. */
export async function readPosts(page: (fields: string, after?: string) => Promise<IgMediaPage>): Promise<IgMedia[]> {
  const out: IgMedia[] = [];
  let fields = `${POST_FIELDS},caption`;
  let after: string | undefined;
  for (let n = 0; n < IG_POSTS_PAGES; n++) {
    const r = await page(fields, after).catch((e) => {
      if (n > 0 || !(e instanceof InstagramError) || !/\bcaption\b/i.test(e.message)) throw e;
      fields = POST_FIELDS;
      return page(fields, after);
    });
    out.push(...(r.data ?? []));
    after = r.paging?.cursors?.after;
    if (!after || (r.data?.length ?? 0) < IG_POSTS_PAGE) break;
  }
  return out;
}

export interface InstagramApi {
  readonly id: "instagram-graph" | "instagram-composio";
  /** Whether a Trial Reel can go out this way (Composio: only for its default Instagram connection). */
  readonly trialNote: string | null;
  /** Creates a container; returns its id. */
  createContainer(p: ContainerParams): Promise<string>;
  /** IN_PROGRESS, FINISHED, ERROR, EXPIRED, PUBLISHED. */
  status(containerId: string): Promise<string>;
  /** Publishes a FINISHED container; returns the media id. */
  publish(containerId: string): Promise<string>;
  media(mediaId: string): Promise<{ permalink?: string; timestamp?: string }>;
  /** The account's posts published between two instants (unix seconds), however they were published; no stories. */
  posts(since: number, until: number): Promise<IgMedia[]>;
  comment(mediaId: string, text: string): Promise<void>;
  reply(commentId: string, text: string): Promise<void>;
  comments(mediaId: string): Promise<IgComment[]>;
  /** metric name → value (views, reach, likes, comments, saved, shares). */
  insights(mediaId: string, metrics: string[]): Promise<Record<string, number | null>>;
  /** Who the connection posts as. */
  verify(): Promise<{ id: string; username: string; followers: number | null }>;
}

/** The way to post for an Instagram account, or null when it isn't connected (no connection, no user id). */
export async function instagramFor(env: Env, fetcher: typeof fetch, a: Account): Promise<InstagramApi | null> {
  if (!a.externalId || !a.connection || a.connection.status === "broken") return null;
  if (a.connection.provider === "instagram") {
    const token = graphToken(await connectionSecret(env, a.connection));
    return token ? new GraphInstagram(token, a.externalId, fetcher) : null;
  }
  const ref = composioRef(a);
  return ref && env.COMPOSIO_CONSUMER_KEY
    ? new ComposioInstagram(env.COMPOSIO_CONSUMER_KEY, ref, a.externalId, fetcher)
    : null;
}
