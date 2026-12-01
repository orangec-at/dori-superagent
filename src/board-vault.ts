import { folderMap, folderNotes, type Graph, noteGraph, searchNotes, vaultStats } from "./vault-graph.ts";
import type { VaultIndex, VaultSource } from "./vault-index.ts";

/**
 * What the 옵시디언 tab shows. `off`: the board runs without a vault; `locked`: the viewer passed neither board-auth.ts's
 * reader checks (an allowed tailnet login on any device, or a valid Access token; the vault is shown only to them); `wait`: the first index is being built or
 * failed. Otherwise the search `q` and its results, the open note `n` (null: none; `missing`: `n` is not a note), the
 * open folder `f` and its notes, and the graph: around the open note, else the folder map.
 */
export type VaultView =
  | { kind: "off" }
  | { kind: "locked" }
  | { kind: "wait"; error: string | null }
  | {
      kind: "ready";
      ix: VaultIndex;
      stats: ReturnType<typeof vaultStats>;
      q: string;
      results: number[];
      note: number | null;
      missing: boolean;
      folder: string | null;
      folderList: { list: number[]; total: number } | null;
      graph: Graph;
    };

const Q_MAX = 200;
/** The folder map of an index, drawn once per index (the index is replaced, never changed, when the vault changes). */
const maps = new WeakMap<VaultIndex, Graph>();

/** The tab's view for the page's `q`, `n` and `f`; `allowed`: the viewer passed the board's reader checks. */
export function vaultView(
  source: VaultSource | null,
  params: URLSearchParams,
  allowed: boolean,
  now: number,
): VaultView {
  if (!source) return { kind: "off" };
  if (!allowed) return { kind: "locked" };
  const { index: ix, error } = source.state();
  if (!ix) return { kind: "wait", error };
  const q = (params.get("q") ?? "").slice(0, Q_MAX);
  const n = params.get("n");
  const note = n === null ? null : (ix.byPath.get(n) ?? null);
  const f = params.get("f");
  const folderList = note === null && f !== null ? folderNotes(ix, f) : null;
  const folder = folderList?.total ? f : null;
  let graph = note === null ? maps.get(ix) : noteGraph(ix, note);
  if (!graph) {
    graph = folderMap(ix);
    maps.set(ix, graph);
  }
  return {
    kind: "ready",
    ix,
    stats: vaultStats(ix, now),
    q,
    results: searchNotes(ix, q),
    note,
    missing: n !== null && note === null,
    folder,
    folderList: folder === null ? null : folderList,
    graph,
  };
}
