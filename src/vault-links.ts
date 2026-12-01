import { posix } from "node:path";

/**
 * The links one vault note writes, as Obsidian reads them: `[[wiki]]` links (and `![[embeds]]`) with their alias after
 * `|` and their heading or block anchor after `#` dropped, and markdown links `[text](path.md)` to a relative or
 * vault-root path. Links inside fenced code blocks and inline code are not links. Web links and links to files that are
 * not notes are left out.
 */
export type LinkTargets = { wiki: string[]; md: string[] };

const FENCE = /^(\s*)(```|~~~)[^\n]*\n[\s\S]*?^\1\2[^\n]*$/gm;
const INLINE_CODE = /`[^`\n]*`/g;
const WIKI = /!?\[\[([^[\]\n]+?)\]\]/g;
const MD = /\[[^\]\n]*\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+"[^"\n]*")?\s*\)/g;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const OTHER_FILE = /\.(?!md$)[a-z0-9]{1,5}$/i;

export function parseLinks(text: string): LinkTargets {
  const body = text.replace(FENCE, "").replace(INLINE_CODE, "");
  const wiki: string[] = [];
  const md: string[] = [];
  for (const m of body.matchAll(WIKI)) {
    // A wiki link inside a table escapes its alias bar as `\|`.
    const target = (m[1] ?? "").split(/\\?\|/)[0]!.split("#")[0]!.trim();
    if (target !== "" && !OTHER_FILE.test(target)) wiki.push(target);
  }
  for (const m of body.matchAll(MD)) {
    let raw = (m[1] ?? "").replace(/^<|>$/g, "");
    if (SCHEME.test(raw) || raw.startsWith("#")) continue;
    raw = raw.split("#")[0]!.split("?")[0]!;
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // A stray % is part of the name.
    }
    raw = raw.trim();
    if (raw !== "" && !OTHER_FILE.test(raw)) md.push(raw);
  }
  return { wiki, md };
}

const key = (p: string): string => p.normalize("NFC").toLowerCase();
const stem = (p: string): string => p.replace(/\.md$/i, "");
const dirOf = (p: string): string => posix.dirname(p);
/** Fewer folders first, then the shorter path, then by name: Obsidian's "shortest path" pick among same-named notes. */
const shorter = (a: string, b: string): number =>
  a.split("/").length - b.split("/").length || a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

/**
 * Finds the note a link points at among `paths` (the indexed notes, vault-relative, with `.md`), or null. A bare name
 * is the note of that name in the linking note's own folder, else the one with the shortest path; a link with a folder
 * in it is a path from the vault root when one matches, else the shortest path that ends with it. A markdown link is relative to the linking note, then to the vault root, then read
 * as a name the same way. Matching ignores case, as Obsidian does.
 */
export function linkResolver(paths: readonly string[]): (target: string, from: string, md: boolean) => string | null {
  const byPath = new Map<string, string>();
  const byName = new Map<string, string[]>();
  for (const p of [...paths].sort(shorter)) {
    byPath.set(key(stem(p)), p);
    const name = key(posix.basename(stem(p)));
    const list = byName.get(name);
    if (list) list.push(p);
    else byName.set(name, [p]);
  }
  const exact = (p: string): string | null => {
    const n = posix.normalize(p);
    return n.startsWith("../") ? null : (byPath.get(key(stem(n))) ?? null);
  };
  const named = (target: string, from: string): string | null => {
    const t = key(stem(target)).replace(/^\/+/, "");
    const list = byName.get(posix.basename(t)) ?? [];
    const fits = t.includes("/") ? list.filter((p) => key(stem(p)).endsWith(`/${t}`)) : list;
    return fits.find((p) => dirOf(p) === dirOf(from)) ?? fits[0] ?? null;
  };
  return (target, from, md) => {
    const rel = target.startsWith("./") || target.startsWith("../");
    if (md || rel) {
      const local = target.startsWith("/") ? null : exact(posix.join(dirOf(from), target));
      if (local) return local;
      if (rel) return null;
    }
    const path = target.replace(/^\/+/, "");
    return (path.includes("/") ? exact(path) : null) ?? named(path, from);
  };
}
