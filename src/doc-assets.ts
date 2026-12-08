import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { inHome, realOrNull } from "./board-avatars.ts";
import { SECURITY_HEADERS, text } from "./board-static.ts";
import { Refusal } from "./refusal.ts";

/**
 * A document's pictures: DORI_HOME/docs/assets/<id>/<name>, copied there by `dori doc add --image`. A new version of
 * the id brings its own set; the set before it moves next to the old markdown, docs/.history/<id>/<stamp>.assets/.
 * The board serves them at GET /docs/asset?d=<id>&f=<name> to whoever may read the 문서 tab, and docs-md.ts draws
 * `![alt](assets/<name>)` with that URL.
 */
export const IMAGE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};
export const ASSET_MAX = 10 * 1024 * 1024;
/** A picture's name: no slash, no leading dot, an image extension. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.(png|jpe?g|webp)$/i;
export const isAssetName = (name: string): boolean => NAME.test(name);

export const assetsDir = (home: string, id: string): string => join(home, "docs", "assets", id);

/** The file really is the image its extension says: PNG, JPEG or WebP magic bytes. */
function looksLike(ext: string, b: Uint8Array): boolean {
  const at = (i: number, ...xs: number[]): boolean => xs.every((x, k) => b[i + k] === x);
  if (ext === ".png") return at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (ext === ".webp") return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50);
  return at(0, 0xff, 0xd8, 0xff);
}

export type Picture = { name: string; bytes: Uint8Array };

/** Reads and checks every --image before anything is written: a missing, oversized, mistyped or repeated one refuses. */
export function readPictures(paths: string[]): Picture[] {
  const seen = new Set<string>();
  return paths.map((p) => {
    const name = basename(p);
    if (!NAME.test(name))
      throw new Refusal(`--image name must be letters, digits, . _ - with .png, .jpg, .jpeg or .webp: ${name}`);
    if (seen.has(name.toLowerCase())) throw new Refusal(`--image given twice: ${name}`);
    seen.add(name.toLowerCase());
    const st = statSync(p, { throwIfNoEntry: false });
    if (!st?.isFile()) throw new Refusal(`cannot read ${p}`);
    if (st.size > ASSET_MAX) throw new Refusal(`--image larger than ${ASSET_MAX / 1024 / 1024} MB: ${name}`);
    const bytes = new Uint8Array(readFileSync(p));
    if (!looksLike(extname(name).toLowerCase(), bytes))
      throw new Refusal(`--image is not the image its name says: ${name}`);
    return { name, bytes };
  });
}

/** Writes the pictures into a staging folder beside assets/<id>, to be swapped in by swapAssets. */
export function stageAssets(home: string, id: string, pictures: Picture[]): string | null {
  if (pictures.length === 0) return null;
  const stage = `${assetsDir(home, id)}.tmp-${randomBytes(4).toString("hex")}`;
  mkdirSync(stage, { recursive: true });
  for (const p of pictures) writeFileSync(join(stage, p.name), p.bytes);
  return stage;
}

/** The old set (if any) moves to `historyMd` with .assets for .md/.html; the staged set (if any) becomes assets/<id>. */
export function swapAssets(home: string, id: string, stage: string | null, historyMd: string | null): void {
  const current = assetsDir(home, id);
  if (existsSync(current)) {
    if (historyMd) renameSync(current, historyMd.replace(/\.(md|html)$/, ".assets"));
    else rmSync(current, { recursive: true, force: true });
  }
  if (stage) renameSync(stage, current);
}

/** GET /docs/asset?d=<id>&f=<name>: the picture with its image type, or 404 for anything else. */
export function docAssetResponse(home: string, q: URLSearchParams, isDocId: (id: string) => boolean): Response {
  const id = q.get("d") ?? "";
  const name = q.get("f") ?? "";
  if (!isDocId(id) || !NAME.test(name)) return text("not found", 404);
  const root = realOrNull(assetsDir(home, id));
  const real = root && realOrNull(join(root, name));
  const st = real && inHome(root, real) ? statSync(real, { throwIfNoEntry: false }) : null;
  if (!real || !st?.isFile() || st.size > ASSET_MAX) return text("not found", 404);
  return new Response(Bun.file(real), {
    headers: {
      ...SECURITY_HEADERS,
      "content-type": IMAGE_TYPES[extname(name).toLowerCase()]!,
      "cache-control": "private, max-age=300",
    },
  });
}
