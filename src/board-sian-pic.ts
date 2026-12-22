import { mkdirSync, readdirSync, realpathSync, renameSync, rmSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { FOLDER, folderPath, sizeOf } from "./board-sian.ts";
import { SECURITY_HEADERS, text } from "./board-static.ts";

/**
 * The 시안판's pictures (board-sian.ts lists them): a preview made once and kept under board/sian-thumbs, the original
 * only when opened. The address carries the picture's version (`r`), so it may be cached for a day.
 */

/**
 * The file a `p` names, only a .png inside one of the 재일 앱 folders under out/ (no `..`, no link leading out of that
 * folder), else null.
 */
function picPath(home: string, p: string): string | null {
  const parts = p.split("/");
  if (!FOLDER.test(parts[0] ?? "") || !p.toLowerCase().endsWith(".png")) return null;
  if (parts.some((s) => s === "" || s === "." || s === ".." || s.includes("\\") || s.includes("\0"))) return null;
  const folder = folderPath(home, parts[0]!);
  try {
    const real = folder ? realpathSync(join(folder, ...parts.slice(1))) : "";
    return folder && real.startsWith(folder + sep) && statSync(real).isFile() ? real : null;
  } catch {
    return null;
  }
}

/** The previews' width: sharp on a phone at the canvas's usual zoom; anything closer opens the original. */
const THUMB = 720;

/**
 * A picture's preview: made once per version, written whole before it is renamed in place (a request at the same time
 * never reads half of it), the same picture's older previews removed.
 */
async function preview(home: string, p: string, file: string): Promise<string> {
  const st = statSync(file);
  const dir = join(home, "board", "sian-thumbs");
  const mine = `${Bun.hash(p).toString(36)}-`;
  const thumb = join(dir, `${mine}${Bun.hash(`${st.size}-${st.mtimeMs}`).toString(36)}.webp`);
  if (await Bun.file(thumb).exists()) return thumb;
  mkdirSync(dir, { recursive: true });
  const img = Bun.file(file).image();
  const bytes = await ((sizeOf(file)?.[0] ?? 0) > THUMB ? img.resize(THUMB) : img).webp().bytes();
  const part = `${thumb}.${process.pid}-${crypto.randomUUID()}.part`;
  await Bun.write(part, bytes);
  renameSync(part, thumb);
  for (const old of readdirSync(dir))
    if (old.startsWith(mine) && old.endsWith(".webp") && join(dir, old) !== thumb)
      rmSync(join(dir, old), { force: true });
  return thumb;
}

/** `/api/v1/sian/pic?p=&r=&s=o`: a picture's preview (webp), or with `s=o` the original as it is. */
export async function sianPic(home: string, url: URL): Promise<Response> {
  const p = url.searchParams.get("p") ?? "";
  const file = picPath(home, p);
  if (!file) return text("no such picture", 404);
  const headers = { ...SECURITY_HEADERS, "cache-control": "private, max-age=86400" };
  if (url.searchParams.get("s") === "o")
    return new Response(Bun.file(file), { headers: { ...headers, "content-type": "image/png" } });
  return new Response(Bun.file(await preview(home, p, file)), {
    headers: { ...headers, "content-type": "image/webp" },
  });
}
