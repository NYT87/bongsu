// A workspace's media folder: the one folder of the media store its files live in (workspace_settings.media_folder),
// unique among workspaces so two never share files. The name is a single path segment, so it can't climb out.

import type { Db } from "../db";

export class FolderError extends Error {}

const MAX = 60;
const ALLOWED = /^[A-Za-z0-9_ -]+$/;

/** `<folder>` or `<folder>/<rest>`: a path inside a workspace's folder. `rest` may start or end with a slash; an
 *  empty, `.` or `..` segment in it throws (plan data builds these paths, and `..` would climb out of the folder). */
export const mediaPath = (folder: string, rest = ""): string => {
  const r = rest.replace(/^\/+|\/+$/g, "");
  if (r !== "" && r.split("/").some((x) => x === "" || x === "." || x === ".."))
    throw new FolderError(`not a path inside the folder: ${rest}`);
  return r ? `${folder}/${r}` : folder;
};

/** Where uploads from the app and the agent API land in a workspace's folder (the inbox scan skips `_` folders), and
 *  where the ones no draft used are moved after a week. */
export const uploadsPath = (folder: string) => mediaPath(folder, "_uploads");
export const unusedPath = (folder: string) => mediaPath(folder, "_unused");

/** The trimmed name when it can be a folder: 1 to 60 letters, digits, `-`, `_` and spaces, not `.` or `..`. */
export function checkFolderName(name: string): string {
  const n = name.trim();
  if (!n) throw new FolderError("the folder needs a name");
  if (n.length > MAX) throw new FolderError(`the folder's name is at most ${MAX} characters`);
  if (n === "." || n === ".." || !ALLOWED.test(n))
    throw new FolderError("the folder's name may hold letters, digits, - _ and spaces");
  return n;
}

/** Whether another workspace has the name as its folder, in any case: a disk on macOS or Windows (the local store)
 *  or a Drive name search would take `uploads` for `UPLOADS`, and so another workspace's files. The unique index is on
 *  LOWER(media_folder) too. */
export async function folderTaken(db: Db, name: string, exceptWorkspace = ""): Promise<boolean> {
  return !!(await db
    .prepare("SELECT 1 FROM workspace_settings WHERE LOWER(media_folder) = LOWER(?1) AND workspace_id <> ?2")
    .bind(name, exceptWorkspace)
    .first());
}
