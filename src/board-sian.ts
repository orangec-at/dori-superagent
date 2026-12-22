import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { SECURITY_HEADERS, text } from "./board-static.ts";

/**
 * The 시안판 tab (/app/log/sian): the 재일 앱 mock-ups lanes leave under DORI_HOME/out, one folder a lane, drawn as
 * rows of 기능 on a canvas. The pictures are only read: the list names each by its path under out/, a small preview
 * is made (and kept under board/sian-thumbs) the first time it is asked, and the original is sent only when opened.
 */

/** A lane's folder of 재일 앱 mock-ups. */
const FOLDER = /^(?:sf-|self-friend|jaeil-app)[\w.-]*$/;

/** The 기능 rows, in the order the tab draws them; a folder joins the first whose words its name holds, else 기타. */
const FEATURES: [key: string, label: string, words: RegExp][] = [
  ["writing", "글방", /writing|drafts|typing|rewrite|home-mock|origin|input-kb|order-notes/],
  ["star", "별", /star|corpus/],
  ["today", "오늘", /ia-step1|focus-game/],
  ["log", "기록", /self-sync/],
  ["cycle", "주기", /ia-step2|plan|ui-v3|v3-renders/],
  ["ia", "IA", /ia-review|ia-current/],
  ["face", "꾸미기", /avatar/],
  ["widget", "위젯", /widget/],
  ["icon", "아이콘", /icon/],
];

/** fold: the folded Fold (360/330dp), open: unfolded (840/690dp), long: folded, scrolled whole; one: no pair. */
type View = "fold" | "open" | "long" | "one";
type Pic = { p: string; w: number; h: number; v: View; dp: number | null };
type Tile = { name: string; pics: Pic[]; from?: string };
type Board = { folder: string; title: string; date: string; tiles: Tile[] };
type Row = { key: string; label: string; boards: Board[] };

const ORDER: Record<View, number> = { fold: 0, open: 1, long: 2, one: 3 };
const byName = (a: string, b: string): number => a.localeCompare(b, "ko", { numeric: true });

/** A PNG's size from its IHDR, null for anything else. */
function sizeOf(path: string): [number, number] | null {
  const b = Buffer.alloc(24);
  const fd = openSync(path, "r");
  try {
    readSync(fd, b, 0, 24, 0);
  } finally {
    closeSync(fd);
  }
  return b.toString("latin1", 12, 16) === "IHDR" ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null;
}

function pngs(dir: string, rel: string[] = []): string[][] {
  const found: string[][] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) found.push(...pngs(join(dir, e.name), [...rel, e.name]));
    else if (e.isFile() && e.name.toLowerCase().endsWith(".png")) found.push([...rel, e.name]);
  }
  return found;
}

const sideOf = (dp: string, long: string | undefined): View =>
  dp === "840" || dp === "690" ? "open" : long ? "long" : "fold";

/**
 * Which side of the Fold a picture is and at what width (dp): from its folder (screens/fold360, open840, fold360-long)
 * or its name (360-a, a-360, a-360-long); the screen's name and folder without them pair its sides.
 */
function viewOf(rel: string[]): { v: View; dp: number | null; dir: string; name: string } {
  let name = rel[rel.length - 1]!.replace(/\.png$/i, "");
  let v: View = "one";
  let dp: number | null = null;
  const dirs = rel.slice(0, -1).map((d) => {
    const s = /^(?:fold|open)(\d+)(-long)?$/.exec(d);
    if (!s) return d;
    v = d.startsWith("open") ? "open" : sideOf(s[1]!, s[2]);
    dp = Number(s[1]);
    return "*";
  });
  const sized = /^(3[36]0|840|690)-(.+)$/.exec(name) ?? /^(.+)-(3[36]0|840|690)(-long)?$/.exec(name);
  if (v === "one" && sized) {
    const [n, d, long] = /^\d/.test(sized[1]!) ? [sized[2]!, sized[1]!, undefined] : [sized[1]!, sized[2]!, sized[3]];
    [v, dp, name] = [sideOf(d, long), Number(d), n];
  }
  return { v, dp, dir: dirs.join("/"), name };
}

/** A folder's title: the first line of its notes.md, README.md or index.md, else the folder's name. */
function titleOf(dir: string, folder: string): string {
  for (const n of ["notes.md", "README.md", "index.md"]) {
    try {
      const line =
        readFileSync(join(dir, n), "utf8")
          .split("\n")
          .find((l) => l.trim()) ?? "";
      const t = line
        .replace(/^#+\s*/, "")
        .replace(/\*\*/g, "")
        .trim();
      if (t) return t.length > 90 ? `${t.slice(0, 89)}…` : t;
    } catch {
      // no such note: try the next
    }
  }
  return folder;
}

/** When a 판 or a screen was last rendered (ms): orders them newest first, never sent. */
type Dated<T> = T & { at: number };
type Rendered = Dated<Omit<Board, "tiles">> & { tiles: Dated<Tile>[] };

/** One folder's 판: its pictures paired by screen (접은 | 펼친 | 긴), the paired screens first, then folder and name order. */
function boardOf(out: string, folder: string): Rendered {
  const dir = join(out, folder);
  const tiles = new Map<string, Dated<Tile> & { dir: string }>();
  for (const rel of pngs(dir)) {
    const file = join(dir, ...rel);
    const size = sizeOf(file);
    if (!size) continue;
    const { v, dp, dir: d, name } = viewOf(rel);
    const key = v === "one" ? `${d}/${name}/one` : `${d}/${name}`;
    const t = tiles.get(key) ?? {
      name: d && d !== "*" ? `${d.replace("/*", "")}/${name}` : name,
      pics: [],
      dir: d,
      at: 0,
    };
    t.pics.push({ p: [folder, ...rel].join("/"), w: size[0], h: size[1], v, dp });
    t.at = Math.max(t.at, statSync(file).mtimeMs);
    tiles.set(key, t);
  }
  const paired = (t: Tile): number =>
    t.pics.some((p) => p.v === "open") && t.pics.some((p) => p.v !== "open") ? 0 : 1;
  const sorted = [...tiles.values()].sort(
    (a, b) => paired(a) - paired(b) || byName(a.dir, b.dir) || byName(a.name, b.name),
  );
  const date = /-(\d\d)(\d\d)(?=-|$)/.exec(folder.replace(/-(?:impl|mock)$/, ""));
  return {
    folder,
    title: titleOf(dir, folder),
    date: date ? `${date[1]}.${date[2]}` : "",
    at: Math.max(0, ...sorted.map((t) => t.at)),
    tiles: sorted.map(({ name, pics, at }) => ({
      name,
      at,
      pics: pics.sort((a, b) => ORDER[a.v] - ORDER[b.v] || (b.dp ?? 0) - (a.dp ?? 0)),
    })),
  };
}

/** The 판 as the tab draws it: the render times stay here. */
const shown = ({ folder, title, date, tiles }: Rendered): Board => ({
  folder,
  title,
  date,
  tiles: tiles.map(({ name, pics, from }) => ({ name, pics, ...(from ? { from } : {}) })),
});

/** An implemented screen of the app, not a sheet that lays several side by side (compare, contact, sheet). */
const isScreen = (name: string): boolean => name.startsWith("impl/") && !/compare|contact|sheet/.test(name);

/**
 * The 지금 앱 row: the implemented screens (an `impl/` folder) of the newest folders that have them, the last rendered
 * first, so the next lane that renders the app the same way shows here by itself.
 */
function nowRow(boards: Rendered[]): Row {
  const built = boards.filter((b) => b.tiles.some((t) => isScreen(t.name)));
  const last = built
    .map((b) => b.date)
    .sort()
    .at(-1);
  const tiles = built
    .filter((b) => b.date === last)
    .flatMap((b) => b.tiles.filter((t) => isScreen(t.name)).map((t) => ({ ...t, from: b.folder })))
    .sort((a, b) => b.at - a.at);
  const board = { folder: "", title: `가장 최근 구현 렌더${last ? ` (${last})` : ""}`, date: last ?? "", at: 0, tiles };
  return { key: "now", label: "지금 앱", boards: tiles.length ? [shown(board)] : [] };
}

/** `/api/v1/sian`: the rows, 지금 앱 first, each 기능's 판 newest first (the date in its name, then its last render). */
export function sianList(home: string): { rows: Row[] } {
  const out = join(home, "out");
  let names: string[];
  try {
    names = readdirSync(out, { withFileTypes: true })
      .filter((e) => (e.isDirectory() || e.isSymbolicLink()) && FOLDER.test(e.name))
      .map((e) => e.name);
  } catch {
    return { rows: [] };
  }
  const boards = names
    .filter((n) => statSync(join(out, n)).isDirectory())
    .map((n) => boardOf(out, n))
    .filter((b) => b.tiles.length > 0)
    .sort((a, b) => byName(b.date, a.date) || b.at - a.at || byName(a.folder, b.folder));
  const rows: Row[] = [...FEATURES, ["etc", "기타", /$^/] as const].map(([key, label]) => ({ key, label, boards: [] }));
  for (const b of boards) {
    const at = FEATURES.findIndex(([, , words]) => words.test(b.folder));
    rows[at < 0 ? rows.length - 1 : at]!.boards.push(shown(b));
  }
  return { rows: [nowRow(boards), ...rows].filter((r) => r.boards.length > 0) };
}

/**
 * The file a `p` names, only a .png inside one of the 재일 앱 folders under out/ (no `..`, no link leading out of it),
 * else null.
 */
function picPath(home: string, p: string): string | null {
  const parts = p.split("/");
  if (!FOLDER.test(parts[0] ?? "") || !p.toLowerCase().endsWith(".png")) return null;
  if (parts.some((s) => s === "" || s === "." || s === ".." || s.includes("\\") || s.includes("\0"))) return null;
  try {
    const root = realpathSync(join(home, "out"));
    const real = realpathSync(join(home, "out", ...parts));
    return real.startsWith(root + sep) && statSync(real).isFile() ? real : null;
  } catch {
    return null;
  }
}

/** The previews' width: sharp on a phone at the canvas's usual zoom; anything closer opens the original. */
const THUMB = 720;

/** `/api/v1/sian/pic?p=&s=o`: a picture's preview (webp, made once), or with `s=o` the original as it is. */
export async function sianPic(home: string, url: URL): Promise<Response> {
  const p = url.searchParams.get("p") ?? "";
  const file = picPath(home, p);
  if (!file) return text("no such picture", 404);
  const cache = { ...SECURITY_HEADERS, "cache-control": "private, max-age=86400" };
  if (url.searchParams.get("s") === "o")
    return new Response(Bun.file(file), { headers: { ...cache, "content-type": "image/png" } });
  const st = statSync(file);
  const dir = join(home, "board", "sian-thumbs");
  const thumb = join(dir, `${Bun.hash(`${p}\n${st.size}\n${st.mtimeMs}`).toString(36)}.webp`);
  if (!(await Bun.file(thumb).exists())) {
    mkdirSync(dir, { recursive: true });
    const img = Bun.file(file).image();
    const bytes = await ((sizeOf(file)?.[0] ?? 0) > THUMB ? img.resize(THUMB) : img).webp().bytes();
    await Bun.write(thumb, bytes);
  }
  return new Response(Bun.file(thumb), { headers: { ...cache, "content-type": "image/webp" } });
}
