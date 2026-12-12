import { type Ask, askFor } from "./asks.ts";
import { askWhen, decideOrder } from "./board-asks-html.ts";
import type { LiveState, LiveStatus } from "./board-live.ts";
import { ago, askCard, esc } from "./board-thread-html.ts";

export const ORDER: LiveStatus[] = ["working", "done", "failed", "unsure", "unknown", "idle"];
/**
 * Which floor answers for an ask: its project's owning team (from the teams' own notes, kept here as code), else 대표실.
 */
export const FLOOR_OF: Record<string, string> = {
  drawhatha: "biz",
  coupas: "biz",
  vibeguard: "biz",
  sales: "biz",
  "yoga-studio": "biz",
  "dori-superagent": "dev",
};
/** A team's floor under the leads' roof (RF), top first; a team not named here has no floor sign and sits below them. */
const FLOORS: [string, string][] = [
  ["dev", "3F"],
  ["video-design", "2F"],
  ["biz", "1F"],
];
export const floorSign = (team: string): string => FLOORS.find(([id]) => id === team)?.[1] ?? "";
export const floorRank = (team: string): number => {
  const i = FLOORS.findIndex(([id]) => id === team);
  return i < 0 ? FLOORS.length : i;
};

/**
 * jaeil's open asks with what the cards need: the time, the board's write token (null: read-only device), the ask whose
 * detail is open (`pick`) and the view's `by` for the links.
 */
export type Agenda = { asks: Ask[]; now: number; token: string | null; pick?: string | null; by?: string | null };
export type Stage = "new" | "seen" | "sent";
const SHOWN = 4;

/** 답함 once the board sent an answer, 보는 중 once jaeil opened its detail, else 새로 옴. */
export const askStage = (a: Ask): Stage => (a.sent ? "sent" : a.openedAt !== undefined ? "seen" : "new");

export const officeHref = (by: string | null | undefined, key: "c" | "d", id: string): string =>
  `/?tab=office${by ? `&by=${encodeURIComponent(by)}` : ""}&${key}=${encodeURIComponent(id).replace(/%3A/g, ":")}`;

/** One kanban column: the first asks in decideOrder as links to their detail, the rest counted. */
function column(stage: Stage, title: string, hint: string, a: Agenda): string {
  const asks = decideOrder(
    a.asks.filter((x) => askStage(x) === stage),
    a.now,
  );
  const cards = asks
    .slice(0, SHOWN)
    .map((x) => {
      const meta = `${x.project ?? ""}${x.project ? " · " : ""}${stage === "sent" ? `답 ${x.sent?.choice ?? ""} · ${ago(a.now, x.sent?.at ?? a.now)}` : askWhen(x, a.now)}`;
      return `<a class="kc${x.id === a.pick ? " on" : ""}" href="${esc(officeHref(a.by, "d", x.id))}" data-ask="${esc(x.id)}"><b title="${esc(x.question)}">${esc(x.question)}</b><span>${esc(meta)}</span></a>`;
    })
    .join("");
  const more = asks.length > SHOWN ? `<a class="amore" href="/?tab=asks">+${asks.length - SHOWN}건 더</a>` : "";
  return `<section class="kl${stage === "sent" ? " ans" : ""}" data-stage="${stage}"><h4>${title} · ${asks.length} <small>${hint}</small></h4>${cards}${more}</section>`;
}

/** The company's title over 대표실's 결정 칸반: jaeil's open asks as 새로 옴 / 보는 중 / 답함. */
export function hq(a: Agenda): string {
  return `<h2 class="co" id="hq" data-hq>🏢 도리 컴퍼니 · 대표실 <span>열린 안건 <b>${a.asks.length}</b></span></h2><div class="kb3">${column("new", "새로 옴", "", a)}${column("seen", "보는 중", "자세히 연 적 있음", a)}${column("sent", "답함", "봇 처리 대기", a)}</div>`;
}

/** The right pane for an open ask: the 확인 필요 tab's card with its /decide buttons, or a note when it is gone. */
export function askAside(asks: Ask[], id: string, now: number, token: string | null): string {
  const a = asks.find((x) => x.id === id && askFor(x) === "jaeil");
  const body = a
    ? `${askCard(a, now, token, true, askWhen(a, now))}${token ? "" : `<p class="note">읽기 전용이에요. 허용된 계정·기기로 열어야 답할 수 있어요.</p>`}`
    : `<p class="note">이 안건은 닫혔거나 없어요.</p>`;
  return `<aside class="detail" aria-label="안건 자세히"><p class="meta">자세히 · 안건</p>${body}</aside>`;
}

/** The list column on the 사무실 tab: a link to 대표실 and to each floor of the building in the main pane. */
export function officeNav(live: LiveState | null, checks: Ask[]): string {
  const mine = checks.filter((a) => askFor(a) === "jaeil").length;
  const teams = [...(live?.teams?.teams ?? [])].sort((x, y) => floorRank(x.id) - floorRank(y.id));
  const floors = teams.map(
    (t) => `<a href="#team-${esc(t.id)}">${floorSign(t.id) ? `${floorSign(t.id)} · ` : ""}${esc(t.name)}</a>`,
  );
  return `<nav class="ofn"><a href="#hq">대표실 · 열린 안건 ${mine}</a>${teams.length ? '<a href="#team-lead">RF · 조율</a>' : ""}${floors.join("")}</nav>`;
}
