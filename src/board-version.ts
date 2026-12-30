import { createHash } from "node:crypto";
import type { GatewayLookup } from "./board-gateway.ts";
import type { View } from "./board-list-html.ts";
import { type BoardState, boardState } from "./board-state.ts";
import type { ChannelSource } from "./channel-source.ts";
import { docsScope, docsView, readDoc } from "./docs.ts";
import type { Store } from "./store.ts";

const VERSION_REUSE_MS = 2_000;

const hash = (v: unknown): string => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);

/**
 * The version of a 문서 tab scope (docs.ts docsScope): only the opened document (its own row in the list beside it is
 * the same file; the other rows are not watched), or only the list and its project chips. A lane report or a ledger line
 * changes the board's version but not these, so the operator reading a document is not asked to reload it. Null for any
 * other scope.
 */
function scopeVersion(home: string, scope: string): string | null {
  if (scope.startsWith("doc:")) return hash(readDoc(home, scope.slice(4)));
  if (!scope.startsWith("docs:")) return null;
  const { list, projects } = docsView(home, scope.slice(5) || null, null);
  return hash({ list, projects });
}

/**
 * The page's version: what it shows, without the clock and without when a bot or Muse last came by (Muse does every few
 * minutes; what it did or missed changes the version by itself). `gateway` is the page's own, so both read one state. The page polls it and reloads when it changes. Every open tab
 * polls /api/version, so `polled` reuses its answer for a moment and polling cannot make the board re-read its files.
 * `fresh` is the version after a background write (board-inline.ts): the page takes it and the next poll answers the
 * same, so the page does not reload for its own write. A 문서 tab page shows and polls its own scope instead.
 */
export function boardVersions(store: Store, now: () => number, sources: ChannelSource[], gateway?: GatewayLookup) {
  const of = (s: BoardState): string => {
    const agents = s.agents.map((a) => (a.presence ? { ...a, at: null } : a));
    return hash({ ...s, agents, generatedAt: 0, chans: sources.map((x) => x.stamp()) });
  };
  let last = { at: Number.NEGATIVE_INFINITY, v: "" };
  const scoped = new Map<string, { at: number; v: string | null }>();
  // The page's own read refreshes the scope (`renew`), so the next poll does not answer an older version than it shows.
  const ofScope = (scope: string, renew: boolean): string | null => {
    const at = now();
    const hit = scoped.get(scope);
    if (hit && !renew && at - hit.at < VERSION_REUSE_MS) return hit.v;
    if (scoped.size > 256) scoped.clear();
    const v = scopeVersion(store.root, scope);
    scoped.set(scope, { at, v });
    return v;
  };
  const fresh = (): string => {
    const at = now();
    last = { at, v: of(boardState(store, at, gateway)) };
    return last.v;
  };
  return {
    of,
    fresh,
    page: (s: BoardState, view: View): string => {
      const scope = docsScope(view);
      return (scope && ofScope(scope, true)) || of(s);
    },
    polled: (scope: string | null = null): string =>
      (scope && ofScope(scope, false)) || (now() - last.at >= VERSION_REUSE_MS ? fresh() : last.v),
  };
}
