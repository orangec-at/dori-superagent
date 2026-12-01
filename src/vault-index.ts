import { statSync } from "node:fs";
import { homedir } from "node:os";
import { join, posix } from "node:path";
import { type LinkTargets, linkResolver, parseLinks } from "./vault-links.ts";
import { NO_HISTORY, readHistory, type VaultCommit, type VaultHistory } from "./vault-git.ts";

/** The vault the 옵시디언 tab reads: the nightly work clone, never the operator's own checkout. DORI_VAULT overrides it. */
export const DEFAULT_VAULT =
  process.env["DORI_VAULT"] ?? join(homedir(), "workspace", "personal", "vault-worktrees", "daily");
/** How often `dori board` checks the vault's files for changes; a page load only reads the index kept in memory. */
export const VAULT_EVERY_MS = 10 * 60_000;
const PREVIEW_LINES = 20;
const PREVIEW_MAX = 3000;
const READ_BATCH = 64;

/** Left out of the list and the graph: drafts, and every dot folder (.obsidian, .git, .trash, agent settings). */
export const excluded = (path: string): boolean => path.split("/").some((s) => s === "draft" || s.startsWith("."));
/** Shown by title and links only: resources/raw holds copies of paid e-books, so its text is never previewed. */
export const noPreview = (path: string): boolean => path.startsWith("resources/raw/");
/** The folder a note counts under on the folder map: its first two folders ("" for a note at the vault root). */
export const groupOf = (path: string): string => path.split("/").slice(0, -1).slice(0, 2).join("/");

export type VaultNote = {
  path: string;
  title: string;
  group: string;
  /** The notes it links to and the notes linking to it, as indexes into `notes`. */
  out: number[];
  in: number[];
  /** Its last change (epoch ms): its last commit, else the file's modified time. */
  at: number;
  commit: VaultCommit | null;
  /** Its first lines after the front matter; null under a folder whose text is not shown. */
  preview: string | null;
};
export type VaultIndex = { notes: VaultNote[]; byPath: Map<string, number>; links: number; recent: VaultCommit[] };

/** What one file read gave, kept so that the next check reads again only the files whose time or size changed. */
type FileRead = { mtime: number; size: number; links: LinkTargets; preview: string | null };

function previewOf(path: string, text: string): string | null {
  if (noPreview(path)) return null;
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---[^\n]*\n?/, "").replace(/^\s*\n/, "");
  return body.split("\n").slice(0, PREVIEW_LINES).join("\n").slice(0, PREVIEW_MAX);
}

/** The index of the notes `files` holds, linked by Obsidian's rules, dated by `history`. */
export function buildIndex(files: ReadonlyMap<string, FileRead>, history: VaultHistory): VaultIndex {
  const paths = [...files.keys()].sort();
  const byPath = new Map(paths.map((p, i) => [p, i]));
  const resolve = linkResolver(paths);
  const notes: VaultNote[] = paths.map((path) => {
    const f = files.get(path)!;
    const commit = history.last.get(path) ?? null;
    const title = posix.basename(path).replace(/\.md$/i, "").normalize("NFC");
    return {
      path,
      title,
      group: groupOf(path),
      out: [],
      in: [],
      at: commit?.at ?? f.mtime,
      commit,
      preview: f.preview,
    };
  });
  let links = 0;
  notes.forEach((n, i) => {
    const { wiki, md } = files.get(n.path)!.links;
    const to = new Set([...wiki.map((t) => resolve(t, n.path, false)), ...md.map((t) => resolve(t, n.path, true))]);
    for (const p of to) {
      const j = p === null ? undefined : byPath.get(p);
      if (j === undefined || j === i) continue;
      n.out.push(j);
      notes[j]!.in.push(i);
      links++;
    }
  });
  const recent = history.recent
    .map((c) => ({ ...c, paths: c.paths.filter((p) => byPath.has(p)) }))
    .filter((c) => c.paths.length);
  return { notes, byPath, links, recent };
}

/** The vault's notes now: each file read again only when its time or size differs from `before`. */
async function scan(root: string, before: ReadonlyMap<string, FileRead>) {
  const paths = [...new Bun.Glob("**/*.md").scanSync({ cwd: root, dot: true, onlyFiles: true })]
    .map((p) => p.split("\\").join("/"))
    .filter((p) => !excluded(p));
  const files = new Map<string, FileRead>();
  const toRead: [string, number, number][] = [];
  for (const p of paths) {
    const st = statSync(join(root, p), { throwIfNoEntry: false });
    if (!st?.isFile()) continue;
    const was = before.get(p);
    if (was && was.mtime === st.mtimeMs && was.size === st.size) files.set(p, was);
    else toRead.push([p, st.mtimeMs, st.size]);
  }
  for (let i = 0; i < toRead.length; i += READ_BATCH)
    await Promise.all(
      toRead.slice(i, i + READ_BATCH).map(async ([p, mtime, size]) => {
        const text = await Bun.file(join(root, p)).text();
        files.set(p, { mtime, size, links: parseLinks(text), preview: previewOf(p, text) });
      }),
    );
  return { files, changed: toRead.length > 0 || files.size !== before.size };
}

/** The index kept in memory, or the reason there is none yet. */
export type VaultState = { root: string; index: VaultIndex | null; error: string | null };
export type VaultSource = { state: () => VaultState; refresh: () => Promise<void> };

/**
 * The vault at `root`, read only: `refresh` rebuilds the index when a note was added, removed or changed since the last
 * check (one at a time; a call while one runs waits for it), `state` is what a page shows. Nothing is ever written.
 */
export function vaultSource(
  root: string,
  history: (root: string, keep: (p: string) => boolean) => Promise<VaultHistory> = readHistory,
  log: (line: string) => void = () => {},
): VaultSource {
  let files: ReadonlyMap<string, FileRead> = new Map();
  let index: VaultIndex | null = null;
  let error: string | null = null;
  let running: Promise<void> | null = null;
  const run = async (): Promise<void> => {
    try {
      const r = await scan(root, files);
      if (index && !r.changed) return;
      const h = await history(root, (p) => r.files.has(p)).catch(() => NO_HISTORY);
      files = r.files;
      index = buildIndex(files, h);
      error = null;
      log(`VAULT_INDEX notes=${index.notes.length} links=${index.links}`);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      log(`VAULT_FAILED ${error}`);
    }
  };
  return {
    state: () => ({ root, index, error }),
    refresh: () => (running ??= run().finally(() => (running = null))),
  };
}
