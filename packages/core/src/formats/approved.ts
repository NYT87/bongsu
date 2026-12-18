// Approvals: what the owner approved, in the exact form approved. Only an approved item is published, and only while
// every fingerprint still matches (texts by sha256, media by store, id and checksum). Stored in the approvals table;
// made by a passkey approval in the app, never with an API key.
import type { MediaRef } from "../media/store";
import { trialModeOf } from "../platforms/instagram";

export type { MediaRef };

export interface Approval {
  line: number;
  key: string;
  /** The account (its id) the approval was given for; null on one older than migration 0010 whose item was gone by
   *  then (never valid: approve again). */
  account: string | null;
  /** Unix seconds, or null when the approval was revoked. A Shorts comment's is 0: it has no time of its own, it goes
   *  out once the video is public. */
  dueAt: number | null;
  captionSha256: string;
  commentSha256: string | null;
  /** The second comment's sha256 (D1 approvals only, migration 0011); null/absent = no second comment. */
  comment2Sha256?: string | null;
  altSha256: string | null;
  media: MediaRef[];
  approvedAt: string;
  /** The channel it was given through ("owner@app", "owner@cli"). */
  approvedBy: string;
  /** The person who approved (approvals.user_id); null on an approval that recorded none. */
  approvedByUser?: string | null;
  /** sha256 of the approved texts (a YouTube video's title, tags, translations) in canonical JSON; null/absent = none. */
  textsSha256?: string | null;
  /** Whether a Trial Reel copy was approved with it; null/absent: approved before this was kept (the switch decides). */
  trial?: boolean | null;
  /** sha256 of the approved post options (optionsSha); null/absent: approved before this was kept. */
  optionsSha256?: string | null;
}

/** sha256 hex of a text, as approval fingerprints use (UTF-8, exactly as stored). */
export async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** JSON with keys sorted at every level and no whitespace, so the same texts always hash the same. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    // undefined values drop out, as JSON.stringify drops them, so texts hash the same after a round trip through the column.
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

/** The fingerprint of the post options an approval covers: Instagram's location and cover frame (the trial switch
 *  and a YouTube video's settings have their own). Always a hash, so null in the column only means an older approval. */
export const optionsSha = (o: { location?: unknown; coverMs?: unknown; trial?: unknown }) =>
  sha256Hex(
    canonicalJson({
      location: typeof o.location === "string" && o.location ? o.location : null,
      coverMs: typeof o.coverMs === "number" ? o.coverMs : null,
      // Only a Trial Reel only is hashed (so approvals from before the modes keep their hash); both rides in approvals.trial.
      ...(trialModeOf(o.trial) === "trial" ? { trialOnly: true } : {}),
    }),
  );

/** The settings a YouTube approval covers: who the video is for and who sees it. The category is left out (it only
 *  files the video). */
export interface ApprovedSettings {
  madeForKids: boolean;
  privacy: "public" | "unlisted";
}

/** The covered part of a video's effective settings (the item's options over the channel's defaults). */
export const approvedSettings = (s: ApprovedSettings & { category?: string }): ApprovedSettings => ({
  madeForKids: s.madeForKids,
  privacy: s.privacy,
});

/** The fingerprint a YouTube approval keeps in texts_sha: the texts, the role each media file plays (`video:<id>`,
 *  `subtitle:<lang>:<id>`, `thumbnail:<id>`) and the covered settings. Roles come from file names, which the media key
 *  (id and checksum) doesn't cover, so renaming es.srt to fr.srt must change this. null when there are none of them
 *  (an Instagram item). */
export async function youtubeSha(
  texts: object | null,
  roles: string[] | null,
  settings: ApprovedSettings | null,
): Promise<string | null> {
  if (texts === null && roles === null && settings === null) return null;
  return sha256Hex(
    canonicalJson({
      texts,
      roles: roles ? [...roles].sort() : null,
      settings: settings ? approvedSettings(settings) : null,
    }),
  );
}

/** The settings an approval's fingerprint was made with, when the texts and roles still match it (the four
 *  combinations are tried); null when they don't. Tells "the settings changed" apart from "the texts changed". */
export async function settingsApproved(
  texts: object | null,
  roles: string[] | null,
  sha: string | null,
): Promise<ApprovedSettings | null> {
  for (const madeForKids of [false, true])
    for (const privacy of ["public", "unlisted"] as const)
      if ((await youtubeSha(texts, roles, { madeForKids, privacy })) === sha) return { madeForKids, privacy };
  return null;
}
