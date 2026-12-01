import type { VaultIndex, VaultNote } from "./vault-index.ts";
import { type Edge, layout, type Point } from "./vault-layout.ts";

/**
 * A drawn point: `key` is the folder (folder map) or note path (note graph) it opens, `ring` its distance from the
 * note at the middle (0 the note itself; always 1 on the folder map), `hue` the colour of its top folder.
 */
export type GraphNode = { key: string; label: string; size: number; hue: number; ring: number; x: number; y: number };
/** `tree`: the faint lines from a top folder to its own folders on the folder map. */
export type Graph = { nodes: GraphNode[]; edges: Edge[]; tree: Edge[] };

export const NOTE_GRAPH_MAX = 150;
const DAY = 86_400_000;

const top = (path: string): string => (path.includes("/") ? path.split("/")[0]! : "");
/** A colour per top folder, the same on every page. */
export const hueOf = (path: string): number => Bun.hash.crc32(top(path) || "/") % 360;
const degree = (n: VaultNote): number => n.out.length + n.in.length;

/** The numbers above the map: notes, links, notes with no link either way, notes changed in the last 7 days. */
export function vaultStats(ix: VaultIndex, now: number) {
  return {
    notes: ix.notes.length,
    links: ix.links,
    isolated: ix.notes.filter((n) => degree(n) === 0).length,
    recent: ix.notes.filter((n) => n.at >= now - 7 * DAY).length,
  };
}

/**
 * The folder map: a point per top folder (its size every note under it) and per second folder (the notes under that),
 * a line between two points per folder pair with links between their notes (its weight the number of links).
 */
export function folderMap(ix: VaultIndex): Graph {
  const size = new Map<string, number>();
  for (const n of ix.notes) {
    const t = top(n.path);
    size.set(t, (size.get(t) ?? 0) + 1);
    if (n.group !== t) size.set(n.group, (size.get(n.group) ?? 0) + 1);
  }
  const keys = [...size.keys()].sort(
    (a, b) => (a.includes("/") ? 1 : 0) - (b.includes("/") ? 1 : 0) || (a < b ? -1 : 1),
  );
  const at = new Map(keys.map((k, i) => [k, i]));
  const weights = new Map<string, number>();
  for (const n of ix.notes)
    for (const j of n.out) {
      const a = at.get(n.group)!;
      const b = at.get(ix.notes[j]!.group)!;
      if (a === b) continue;
      const pair = a < b ? `${a} ${b}` : `${b} ${a}`;
      weights.set(pair, (weights.get(pair) ?? 0) + 1);
    }
  const edges = [...weights].map(([pair, w]): Edge => {
    const [a, b] = pair.split(" ").map(Number);
    return { a: a!, b: b!, w };
  });
  const tree = keys.flatMap((k, i): Edge[] => (k.includes("/") ? [{ a: at.get(top(`${k}/x`))!, b: i, w: 8 }] : []));
  const tops = keys.filter((k) => !k.includes("/"));
  const start = keys.map((k): Point => {
    const a = (2 * Math.PI * tops.indexOf(top(`${k}/x`))) / tops.length;
    const r = k.includes("/") ? 0.4 : 0.3;
    const wiggle = k.includes("/") ? (((Bun.hash.crc32(k) % 100) - 50) / 50) * 0.35 : 0;
    return [0.5 + r * Math.cos(a + wiggle), 0.5 + r * Math.sin(a + wiggle)];
  });
  const max = Math.max(1, ...size.values());
  const radius = keys.map((k) => 0.012 + 0.06 * Math.sqrt(size.get(k)! / max));
  const pos = layout(start, [...edges, ...tree], radius);
  const nodes = keys.map((k, i): GraphNode => {
    const label = k === "" ? "(최상위)" : k.includes("/") ? k.split("/")[1]! : k;
    return { key: k, label, size: size.get(k)!, hue: hueOf(`${k}/x`), ring: 1, x: pos[i]![0], y: pos[i]![1] };
  });
  return { nodes, edges, tree };
}

/**
 * The note graph around note `c`: the notes it links to and that link to it, then theirs, nearest and most linked
 * first, at most `max` points, with every link between the points drawn.
 */
export function noteGraph(ix: VaultIndex, c: number, max = NOTE_GRAPH_MAX): Graph {
  const near = (i: number): number[] => [...new Set([...ix.notes[i]!.out, ...ix.notes[i]!.in])];
  const ring = new Map<number, number>([[c, 0]]);
  const byDegree = (a: number, b: number): number => degree(ix.notes[b]!) - degree(ix.notes[a]!) || a - b;
  for (const i of near(c)
    .filter((i) => i !== c)
    .sort(byDegree)
    .slice(0, max - 1))
    ring.set(i, 1);
  const score = new Map<number, number>();
  for (const [i, r] of ring)
    if (r === 1) for (const j of near(i)) if (!ring.has(j)) score.set(j, (score.get(j) ?? 0) + 1);
  const second = [...score.keys()].sort((a, b) => score.get(b)! - score.get(a)! || byDegree(a, b));
  for (const j of second.slice(0, Math.max(0, max - ring.size))) ring.set(j, 2);
  const ids = [...ring.keys()];
  const at = new Map(ids.map((id, i) => [id, i]));
  const edges = ids.flatMap((id, i) =>
    ix.notes[id]!.out.flatMap((j): Edge[] => (at.has(j) ? [{ a: i, b: at.get(j)!, w: 1 }] : [])),
  );
  const firsts = ids.filter((id) => ring.get(id) === 1);
  const start = ids.map((id, i): Point => {
    const r = ring.get(id)!;
    if (r === 0) return [0.5, 0.5];
    const via = r === 1 ? id : (near(id).find((j) => ring.get(j) === 1) ?? id);
    const a =
      (2 * Math.PI * Math.max(0, firsts.indexOf(via))) / Math.max(1, firsts.length) + (r === 2 ? (i % 7) * 0.04 : 0);
    return [0.5 + r * 0.2 * Math.cos(a), 0.5 + r * 0.2 * Math.sin(a)];
  });
  const pos = layout(
    start,
    edges,
    ids.map((id) => (id === c ? 0.03 : 0.012)),
    0,
  );
  const nodes = ids.map((id, i): GraphNode => {
    const n = ix.notes[id]!;
    return {
      key: n.path,
      label: n.title,
      size: degree(n),
      hue: hueOf(n.path),
      ring: ring.get(id)!,
      x: pos[i]![0],
      y: pos[i]![1],
    };
  });
  return { nodes, edges, tree: [] };
}

/** Notes whose title holds `q` (case and Unicode form ignored): the exact title, then those starting with it, then the rest; more links first. */
export function searchNotes(ix: VaultIndex, q: string, limit = 30): number[] {
  const want = q.normalize("NFC").trim().toLowerCase();
  if (want === "") return [];
  const rank = (n: VaultNote): number => {
    const t = n.title.toLowerCase();
    return t === want ? 0 : t.startsWith(want) ? 1 : t.includes(want) ? 2 : 3;
  };
  return ix.notes
    .map((n, i) => [i, rank(n)] as const)
    .filter(([, r]) => r < 3)
    .sort(([a, ra], [b, rb]) => ra - rb || degree(ix.notes[b]!) - degree(ix.notes[a]!) || a - b)
    .slice(0, limit)
    .map(([i]) => i);
}

/** The notes under folder `f` (a top folder takes its sub folders' too), more links first. */
export function folderNotes(ix: VaultIndex, f: string, limit = 60): { list: number[]; total: number } {
  const all = ix.notes
    .map((n, i) => [n, i] as const)
    .filter(([n]) => (f.includes("/") || f === "" ? n.group === f : n.path.startsWith(`${f}/`)))
    .sort(([a], [b]) => degree(b) - degree(a))
    .map(([, i]) => i);
  return { list: all.slice(0, limit), total: all.length };
}
