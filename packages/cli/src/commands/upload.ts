import { open } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import { apiFor, CliError, UsageError } from "../client";
import type { Command, Ctx } from "../ctx";
import { emit } from "../output";

interface Target {
  uploadUrl: string;
  method: string;
  headers: Record<string, string>;
  chunked: boolean;
  id: string | null;
  store: string;
}

/** Google Drive takes a resumable upload in pieces of a multiple of 256 KiB. */
export const CHUNK = 32 * 256 * 1024;

/** The types the instance takes; a subtitle file's is the server's to say. */
const TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".m4v": "video/x-m4v",
  ".webm": "video/webm",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".srt": "",
  ".vtt": "",
};

export const upload: Command = {
  name: "upload",
  summary: "upload <file>...                             send media for a draft; prints each file's id",
  async run(ctx: Ctx, args: string[]) {
    if (!args.length) throw new UsageError("upload takes one or more files");
    for (const f of args)
      if (!(extname(f).toLowerCase() in TYPES))
        throw new UsageError(`${f}: only images, videos and subtitle files (<lang>.srt or .vtt)`);
    const api = await apiFor(ctx);
    const files: { file: string; id: string; store: string }[] = [];
    for (const f of args) {
      const path = resolve(ctx.cwd, f);
      const fh = await open(path).catch((e: NodeJS.ErrnoException) => {
        throw new CliError(`can't read ${f}: ${e.code ?? e.message}`);
      });
      try {
        const size = (await fh.stat()).size;
        const name = basename(path);
        const t = await api.post<Target>("/v1/uploads", { name, size, mimeType: TYPES[extname(f).toLowerCase()] });
        const id = t.chunked ? await sendChunks(ctx, t, fh, size) : await sendWhole(ctx, t, fh, size);
        files.push({ file: f, id, store: t.store });
      } finally {
        await fh.close();
      }
    }
    emit(ctx, { files }, () => files.map((x) => `${x.id}  ${x.file}\n`).join(""));
    return 0;
  },
};

type File = Awaited<ReturnType<typeof open>>;

async function piece(fh: File, from: number, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const buf = new Uint8Array(length);
  const { bytesRead } = await fh.read(buf, 0, length, from);
  return buf.subarray(0, bytesRead);
}

async function put(
  ctx: Ctx,
  t: Target,
  headers: Record<string, string>,
  body: Uint8Array<ArrayBuffer>,
): Promise<Response> {
  try {
    return await ctx.fetch(t.uploadUrl, { method: t.method, headers: { ...t.headers, ...headers }, body });
  } catch (e) {
    throw new CliError(`can't reach the media store: ${(e as Error).message}`);
  }
}

/** One PUT of the whole file (S3): the id came with the target. */
async function sendWhole(ctx: Ctx, t: Target, fh: File, size: number): Promise<string> {
  const r = await put(ctx, t, {}, await piece(fh, 0, size));
  if (!r.ok) throw new CliError(`the media store refused the file: ${r.status}`);
  if (!t.id) throw new CliError("the media store didn't name the file");
  return t.id;
}

/** Pieces with Content-Range (Drive): 308 asks for the next, from where its Range says it got to; the last answer is
 *  the file. */
async function sendChunks(ctx: Ctx, t: Target, fh: File, size: number): Promise<string> {
  let from = 0;
  for (;;) {
    const bytes = await piece(fh, from, Math.min(CHUNK, size - from));
    const r = await put(ctx, t, { "content-range": `bytes ${from}-${from + bytes.length - 1}/${size}` }, bytes);
    if (r.status === 308) {
      const got = /bytes=0-(\d+)/.exec(r.headers.get("range") ?? "");
      const next = got ? Number(got[1]) + 1 : from;
      if (next <= from) throw new CliError("the media store took none of a piece");
      from = next;
      continue;
    }
    if (!r.ok) throw new CliError(`the media store refused the file: ${r.status}`);
    const file = (await r.json().catch(() => null)) as { id?: string } | null;
    if (!file?.id) throw new CliError("the media store didn't name the file");
    return file.id;
  }
}
