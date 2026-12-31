import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { View } from "./board-list-html.ts";
import { areaRefusal, areasIn, askedAreas } from "./doc-areas.ts";
import { type Picture, stageAssets, swapAssets } from "./doc-assets.ts";
import { Refusal } from "./refusal.ts";

/**
 * DORI_HOME/docs/<id>.md (or <id>.html for an HTML artifact, shown in a sandboxed frame by doc-frame.ts), one per
 * document of the board's 문서 tab: a YAML front matter (`title`, `date` ISO, optional `project`, `area` (doc-areas.ts)
 * and one-line `summary`) over the body. `dori doc add` writes them; the board only reads them. A new version of an id
 * moves the one before it (of either kind) to docs/.history/<id>/<time>.md|.html, and its pictures (doc-assets.ts) to
 * <time>.assets/ beside it.
 */
export type DocKind = "md" | "html";
export type DocMeta = {
  id: string;
  title: string;
  date: string;
  kind: DocKind;
  project?: string;
  areas?: string[];
  summary?: string;
};
export type Doc = DocMeta & { body: string };
/** The 문서 tab's data: the documents newest first (only project `p`'s when set), every project named, the one `d` opened. */
export type DocsView = { list: DocMeta[]; projects: string[]; p: string | null; open: Doc | null; missing: boolean };

/** `YYYY-MM-DD-<name>`, letters, digits and hyphens only: an id never holds a dot or a slash. */
const ID = /^\d{4}-\d{2}-\d{2}-[A-Za-z0-9][A-Za-z0-9-]{0,59}$/;
const TITLE_MAX = 200;
const KST = 9 * 3_600_000;

export const isDocId = (id: string): boolean => ID.test(id);
/**
 * What a 문서 tab page shows and reloads for (board-version.ts): `doc:<id>` for an opened one, `docs:<p>` for the list.
 * Null for a page that opened a record or a mission over the tab: it shows (and reloads for) the board.
 */
export const docsScope = ({ tab, c, m, p, d }: View): string | null =>
  tab !== "docs" || c || m ? null : d ? `doc:${d}` : `docs:${p ?? ""}`;
const dir = (home: string): string => join(home, "docs");

function unquote(v: string): string {
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    try {
      const s: unknown = JSON.parse(v);
      if (typeof s === "string") return s;
    } catch {
      // not JSON: a YAML double-quoted string with other escapes is kept as written
    }
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

/** Splits a `---` front matter of flat `key: value` lines from the body; without one, the whole text is the body. */
export function parseDoc(text: string): { meta: Record<string, string>; body: string } {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = /^([A-Za-z_][\w-]*):[ \t]*(.*)$/.exec(line);
    if (kv) meta[kv[1]!] = unquote(kv[2]!.trim());
  }
  return { meta, body: text.slice(m[0].length) };
}

const KINDS: DocKind[] = ["md", "html"];
/** The kind of the file a document name stands for: .html or .htm is an HTML artifact, anything else markdown. */
export const kindOf = (name: string): DocKind => (/\.html?$/i.test(name) ? "html" : "md");

export function readDoc(home: string, id: string): Doc | null {
  if (!ID.test(id)) return null;
  let text: string | null = null;
  let kind: DocKind = "md";
  for (const k of KINDS) {
    try {
      text = readFileSync(join(dir(home), `${id}.${k}`), "utf8");
      kind = k;
      break;
    } catch {
      // not this kind
    }
  }
  if (text === null) return null;
  const { meta, body } = parseDoc(text);
  const { project, summary } = meta;
  const areas = areasIn(meta["area"]);
  return {
    id,
    title: meta["title"] || id,
    date: meta["date"] ?? "",
    kind,
    ...(project ? { project } : {}),
    ...(areas.length ? { areas } : {}),
    ...(summary ? { summary } : {}),
    body,
  };
}

const timeOf = (date: string): number => {
  const t = Date.parse(date);
  return Number.isNaN(t) ? 0 : t;
};

/** Every document, the newest date first (the id breaks a tie); a name that is not an id is left out. */
export function listDocs(home: string): DocMeta[] {
  let names: string[];
  try {
    names = readdirSync(dir(home));
  } catch {
    return [];
  }
  return names
    .flatMap((n) => {
      const m = /^(.+)\.(md|html)$/.exec(n);
      const doc = m ? readDoc(home, m[1]!) : null;
      if (!doc || doc.kind !== m?.[2]) return [];
      const { body: _, ...meta } = doc;
      return [meta];
    })
    .sort((a, b) => timeOf(b.date) - timeOf(a.date) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

export function docsView(home: string, p: string | null, d: string | null): DocsView {
  const open = d ? readDoc(home, d) : null;
  const list = listDocs(home);
  const projects = [...new Set(list.flatMap((m) => (m.project ? [m.project] : [])))].sort();
  return { list: p ? list.filter((m) => m.project === p) : list, projects, p, open, missing: Boolean(d) && !open };
}

const oneLine = (v: string): string => v.replace(/\s+/g, " ").trim();

/** The id a file gets without --id: today's date in KST and the file's name, or a random name for a name like 보고서.md. */
function idFor(name: string, now: number): string {
  const base = name.replace(/\.(md|markdown|html?)$/i, "");
  if (ID.test(base)) return base;
  const slug = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return `${new Date(now + KST).toISOString().slice(0, 10)}-${slug || `doc-${randomBytes(3).toString("hex")}`}`;
}

/** docs/.history/<id>/<the old version's date>.<kind>, with -2, -3... when that name is taken. */
function historyPath(home: string, id: string, kind: DocKind, date: string, at: string): string {
  const history = join(dir(home), ".history", id);
  mkdirSync(history, { recursive: true });
  const stamp = /^[\w-]+$/.test(date.replace(/[:.]/g, "-")) ? date.replace(/[:.]/g, "-") : at.replace(/[:.]/g, "-");
  let path = join(history, `${stamp}.${kind}`);
  for (let n = 2; existsSync(path); n++) path = join(history, `${stamp}-${n}.${kind}`);
  return path;
}

export type DocAdd = {
  title: string;
  name: string;
  project?: string;
  areas?: string[];
  summary?: string;
  id?: string;
  pictures?: Picture[];
};

/**
 * The areas a document is written with: the ones asked for, else the ones its last version had. A document left with none
 * is refused once every document has an area, and taken until then, so callers from before the areas keep working while
 * the documents written before them are still being filed.
 */
function areasFor(home: string, asked: string[], prev: Doc | null): string[] {
  if (asked.length) return askedAreas(asked);
  if (prev?.areas) return prev.areas;
  const all = listDocs(home);
  if (all.length && all.every((d) => d.areas)) throw areaRefusal("a new document needs an area");
  return [];
}

/** Writes the document (the source's own front matter dropped) and answers its id; an older version goes to .history. */
export function addDoc(home: string, source: string, o: DocAdd, now: number): string {
  const id = o.id ?? idFor(o.name, now);
  if (!ID.test(id)) throw new Refusal(`doc id must look like YYYY-MM-DD-name (letters, digits, hyphens): ${id}`);
  const title = oneLine(o.title);
  if (!title) throw new Refusal("--title must not be empty");
  if (title.length > TITLE_MAX) throw new Refusal(`--title longer than ${TITLE_MAX} characters`);
  const prev = readDoc(home, id);
  const areas = areasFor(home, o.areas ?? [], prev);
  const at = new Date(now).toISOString();
  const head = [
    ["title", title],
    ["date", at],
    ["project", oneLine(o.project ?? "")],
    ["area", areas.join(", ")],
    ["summary", oneLine(o.summary ?? "")],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  const body = parseDoc(source).body;
  mkdirSync(dir(home), { recursive: true });
  const path = join(dir(home), `${id}.${kindOf(o.name)}`);
  // The new version is written in full before the old one moves, so the link never answers "not found" in between.
  writeFileSync(`${path}.tmp`, `---\n${head.join("\n")}\n---\n${body}`);
  const stage = stageAssets(home, id, o.pictures ?? []);
  const old = prev ? historyPath(home, id, prev.kind, prev.date, at) : null;
  if (prev && old) renameSync(join(dir(home), `${id}.${prev.kind}`), old);
  swapAssets(home, id, stage, old);
  renameSync(`${path}.tmp`, path);
  return id;
}

/**
 * The board link of a document: DORI_HOME/board.json `publicUrl` (the https origin the phone opens, e.g.
 * https://host.ts.net:8446) in front of `/?tab=docs&d=<id>`, or the path alone when it is not set.
 */
export const docUrl = (home: string, id: string): string => `${boardBase(home)}/?tab=docs&d=${id}`;

/** board.json `publicUrl` without its trailing slash, or "" when it is not set. */
export function boardBase(home: string): string {
  let base = "";
  try {
    const raw = JSON.parse(readFileSync(join(home, "board.json"), "utf8")) as Record<string, unknown>;
    const v = raw["publicUrl"];
    if (typeof v === "string" && /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?\/?$/.test(v)) base = v.replace(/\/$/, "");
  } catch {
    // no board.json (or not JSON): the path alone
  }
  return base;
}
