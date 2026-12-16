import { createHash } from "node:crypto";
import type { View } from "./board-list-html.ts";
import { type BoardState, boardState } from "./board-state.ts";
import type { ChannelSource } from "./channel-source.ts";
import { docsScope, docsView, readDoc } from "./docs.ts";
import type { Store } from "./store.ts";

const VERSION_REUSE_MS = 2_000;

const hash = (v: unknown): string => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);

/**
 * The version of a 문서 tab scope (docs.ts docsScope): only the opened document, or only the list. A lane report or a
 * ledger line changes the board's version but not these, so the operator reading a document is not asked to reload it.
 * Null for any other scope.
 */
function scopeVersion(home: string, scope: string): string | null {
  if (scope.startsWith("doc:")) return hash(readDoc(home, scope.slice(4)));
  if (scope.startsWith("docs:")) return hash(docsView(home, scope.slice(5) || null, null).list);
  return null;
}

/**
 * The page's version: what it shows, without the clock. The page polls it and reloads when it changes. Every open tab
 * polls /api/version, so `polled` reuses its answer for a moment and polling cannot make the board re-read its files.
 * `fresh` is the version after a background write (board-inline.ts): the page takes it and the next poll answers the
 * same, so the page does not reload for its own write. A 문서 tab page shows and polls its own scope instead.
 */
export function boardVersions(store: Store, now: () => number, sources: ChannelSource[]) {
  const of = (s: BoardState): string => hash({ ...s, generatedAt: 0, chans: sources.map((x) => x.stamp()) });
  let last = { at: Number.NEGATIVE_INFINITY, v: "" };
  const fresh = (): string => {
    const at = now();
    last = { at, v: of(boardState(store, at)) };
    return last.v;
  };
  return {
    of,
    fresh,
    page: (s: BoardState, view: View): string =>
      (view.tab === "docs" && scopeVersion(store.root, docsScope(view.p, view.d))) || of(s),
    polled: (scope: string | null = null): string =>
      (scope && scopeVersion(store.root, scope)) || (now() - last.at >= VERSION_REUSE_MS ? fresh() : last.v),
  };
}
