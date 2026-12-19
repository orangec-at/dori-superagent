import { backlogTab } from "./board-backlog-html.ts";
import { readCoupas } from "./board-coupas.ts";
import { coupasPane, coupasTab } from "./board-coupas-html.ts";
import { readIdeas } from "./board-ideas.ts";
import { ideasPane, ideasTab } from "./board-ideas-html.ts";
import { readPlan, weekOf } from "./board-plan.ts";
import { planPane, planTab } from "./board-plan-html.ts";
import { sheetsView } from "./board-sheets.ts";
import { sheetsTab } from "./board-sheets-html.ts";
import type { BoardState } from "./board-state.ts";
import { SECURITY_HEADERS } from "./board-static.ts";

/**
 * The 쌓인 일 tabs as the old ones draw them (docs/design/board-app.md 3-6): 백로그 from the board's state (no endpoint
 * of its own), 쿠파스's cards and its wide pane, 계획's add line and week (`p`) with the project open (`d`), 아이디언's
 * quick memo, tags and columns (`p`, no card open: its editor stays on `/`, 3-7) and 시트's list (each sheet opens in the
 * old editor). Their forms carry the writer's CSRF token and send through POST /api/v1/coupas, /plan and /ideas.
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
  if (url.pathname === "/api/v1/ideas") {
    const cards = readIdeas(home);
    const t = url.searchParams.get("p");
    return { list: ideasTab(cards, t, x.token), pane: ideasPane(cards, t, null, x.token, x.now) };
  }
  if (url.pathname === "/api/v1/sheets") return { list: sheetsTab(sheetsView(home, null), x.now, x.token) };
  if (url.pathname !== "/api/v1/plan") return null;
  const plan = readPlan(home);
  const w = weekOf(url.searchParams.get("p"));
  return { list: planTab(plan, x.token), pane: planPane(plan, w, url.searchParams.get("d"), x.token, x.now) };
}

/** A write whose old form answers 303 (아이디어) as the /app's `{result}`; a refusal keeps its status and text. */
export const appSent = (res: Response, app: boolean): Response =>
  app && res.status === 303 ? Response.json({ result: "sent" }, { headers: SECURITY_HEADERS }) : res;
