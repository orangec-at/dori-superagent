import { backlogTab } from "./board-backlog-html.ts";
import { readCoupas } from "./board-coupas.ts";
import { coupasPane, coupasTab } from "./board-coupas-html.ts";
import { readPlan, weekOf } from "./board-plan.ts";
import { planPane, planTab } from "./board-plan-html.ts";
import type { BoardState } from "./board-state.ts";

/**
 * The 쌓인 일 tabs as the old ones draw them (docs/design/board-app.md 3-6): 백로그 from the board's state (no endpoint
 * of its own), 쿠파스's cards and its wide pane, and 계획's add line and week (`p`) with the project open (`d`); their
 * forms carry the writer's CSRF token and send through POST /api/v1/coupas and /api/v1/plan.
 */
export function pileApi(
  home: string,
  url: URL,
  x: { now: number; token: string; state: () => BoardState },
): object | null {
  if (url.pathname === "/api/v1/backlog") return { list: backlogTab(x.state().projects) };
  if (url.pathname === "/api/v1/coupas") {
    const c = readCoupas(home);
    return { list: coupasTab(c, x.now, x.token), pane: coupasPane(c, x.now, x.token) };
  }
  if (url.pathname !== "/api/v1/plan") return null;
  const plan = readPlan(home);
  const w = weekOf(url.searchParams.get("p"));
  return { list: planTab(plan, x.token), pane: planPane(plan, w, url.searchParams.get("d"), x.token, x.now) };
}
