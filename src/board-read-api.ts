import type { BoardOptions } from "./board-config.ts";
import { liveState } from "./board-live.ts";
import { boardState } from "./board-state.ts";
import type { Store } from "./store.ts";

/** The JSON reads: answered only to a viewer board-auth.ts accepts as a writer (they carry what the page shows). */
export const READ_API: Record<string, (store: Store, now: number, o: BoardOptions) => unknown> = {
  "/api/board": (store, now, o) => boardState(store, now, o.office?.gateway),
  "/api/live": (store, now, o) => liveState(store, now, o.office?.gateway),
};
