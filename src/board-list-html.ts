import type { Ask } from "./asks.ts";
import type { AgentActivity } from "./board-agents.ts";
import { agentsTab } from "./board-agents-html.ts";
import { backlogTab } from "./board-backlog-html.ts";
import { asksTab } from "./board-asks-html.ts";
import { foldedAsk } from "./board-asks.ts";
import type { LinksRead } from "./board-links-file.ts";
import { linksList } from "./board-links-html.ts";
import type { LiveState } from "./board-live.ts";
import { liveTab } from "./board-live-html.ts";
import { officeNav } from "./board-office-hq.ts";
import type { Timeline } from "./board-timeline.ts";
import { timelineTab } from "./board-timeline-html.ts";
import { avatar, statusPill } from "./board-mission-html.ts";
import type { Mission, MissionCard } from "./board-mission-types.ts";
import type { ProjectGroup } from "./board-state.ts";
import type { Row } from "./board-status.ts";
import { FILTERS, type TaskFilter } from "./board-tasks.ts";
import { TAB_LABELS } from "./board-tab-labels.ts";
import { tabBars } from "./board-tabs-html.ts";
import { workTab } from "./board-work-html.ts";
import { ago, emptyState, esc, mark } from "./board-thread-html.ts";

export type Tab =
  | "work"
  | "asks"
  | "live"
  | "office"
  | "machines"
  | "timeline"
  | "coupas"
  | "sheets"
  | "docs"
  | "ideas"
  | "plan"
  | "ledger"
  | "vault"
  | "agent"
  | "proj"
  | "chan"
  | "mission"
  | "pr"
  | "backlog"
  | "map";
export type Filter = "all" | "mine" | "working";
/**
 * What the page shows: the list tab, its filter, and the selected row or mission (null: the list alone on a phone);
 * on the 프로젝트 tab, the selected project `p` and the project's task filter `k`; on the 채널 tab, the selected channel key `d`;
 * on the 시트 tab, the open sheet `s`; on the 문서 tab, the project filter `p` and the open document `d`; on the 아이디어
 * tab, the tag filter `p` and the open card `d`; on the 계획 tab, the week `p` (0: from today) and the open project `d`.
 */
export type View = {
  tab: Tab;
  f: Filter;
  c: string | null;
  m: string | null;
  p: string | null;
  d: string | null;
  k?: TaskFilter | null;
  by?: "machine" | null;
  s?: string | null;
  /** On the 확인 필요 tab, the project sub tab (null: 전체). */
  proj?: string | null;
};
const TABS = Object.keys(TAB_LABELS) as readonly Tab[];
/** The tabs whose list body the page renders and passes in (the 프로젝트 and 채널 tabs need the messenger copies). */
const RENDERED = ["proj", "chan", "coupas", "sheets", "docs", "ideas", "plan", "ledger", "vault", "machines"] as const;
/** The tabs whose `d` names an open item. */
const WITH_D = (t: string | null): boolean =>
  t !== null && ["chan", "docs", "ideas", "plan", "ledger", "office"].includes(t);

export function viewOf(params: URLSearchParams): View {
  const tab = params.get("tab");
  const f = params.get("f");
  const k = params.get("k");
  return {
    tab: TABS.find((t) => t === tab) ?? "work",
    f: f === "mine" || f === "working" ? f : "all",
    c: params.get("c"),
    m: params.get("m"),
    p: tab === "proj" || tab === "docs" || tab === "ideas" || tab === "plan" ? params.get("p") : null,
    d: WITH_D(tab) ? params.get("d") : null,
    k: tab === "proj" ? (FILTERS.find(([x]) => x === k)?.[0] ?? null) : null,
    by: tab === "office" && params.get("by") === "machine" ? "machine" : null,
    s: tab === "sheets" ? params.get("s") : null,
    proj: tab === "asks" ? params.get("proj") : null,
  };
}

export function hrefOf(v: View, over: Partial<View> = {}): string {
  const n = { ...v, ...over };
  const q = new URLSearchParams();
  if (n.tab !== "work") q.set("tab", n.tab);
  if (n.f !== "all") q.set("f", n.f);
  if (n.c) q.set("c", n.c);
  if (n.m) q.set("m", n.m);
  if ((n.tab === "proj" || n.tab === "docs" || n.tab === "ideas" || n.tab === "plan") && n.p) q.set("p", n.p);
  if (n.tab === "office" && n.by) q.set("by", n.by);
  if (WITH_D(n.tab) && n.d) q.set("d", n.d);
  if (n.tab === "sheets" && n.s) q.set("s", n.s);
  if (n.tab === "asks" && n.proj) q.set("proj", n.proj);
  if (n.tab === "proj" && n.k && n.k !== "all") q.set("k", n.k);
  const s = q.toString();
  return s ? `/?${s}` : "/";
}

function missionTab(missions: Mission[], v: View, now: number): string {
  const html = missions
    .map(
      (m) =>
        `<a class="row${m.id === v.m ? " on" : ""}" href="${esc(hrefOf(v, { m: m.id, c: null }))}#mtop"><span class="avs">${m.actors
          .slice(0, 4)
          .map((a) => avatar(a, "sm"))
          .join(
            "",
          )}</span><span class="rb"><span class="rt"><b>${esc(m.title)}</b><span class="ago">${ago(now, m.at)}</span></span>` +
        `<span class="rs">${statusPill(m.status)} ${m.needs ? '<span class="w s-needs">재일 님 차례</span> · ' : ""}참여 ${m.actors.length} · 단계 ${m.steps.length}</span></span></a>`,
    )
    .join("");
  return html || emptyState("🎯", "이번 주에 묶인 미션이 없어요.");
}

function prTab(rows: Row[], v: View, now: number, selected: string | null): string {
  const groups: [string, (r: Row) => boolean][] = [
    ["재일 님 차례", (r) => r.section === "needs"],
    ["에이전트 작업 중", (r) => r.section === "working" || r.section === "revisit"],
    ["완료", (r) => r.section === "unread" || r.section === "idle"],
  ];
  const lanes = rows.filter((r) => r.kind === "lane" && r.prs.length);
  const html = groups
    .map(([label, test], i) => {
      const list = lanes.filter(test).flatMap((r) => r.prs.map((p) => ({ r, p })));
      if (!list.length) return "";
      const rowsHtml = list
        .map(
          ({ r, p }) =>
            `<a class="row${r.id === selected ? " on" : ""}" href="${esc(hrefOf(v, { c: r.id, m: null }))}">${mark(r)}<span class="rb"><span class="rt"><b>#${p.num} ${esc(r.title)}</b>` +
            `${p.repo ? `<span class="repo">${esc(p.repo.split("/")[1] ?? p.repo)}</span>` : ""}<span class="ago">${r.at ? ago(now, r.at) : ""}</span></span>` +
            `<span class="rs"><span class="w s-${r.section}">${esc(r.word)}</span> · ${esc(r.line)}</span></span></a>`,
        )
        .join("");
      return `<h3 class="sec"><span class="${i === 0 ? "needs" : ""}">${label} <span>${list.length}</span></span></h3>${rowsHtml}`;
    })
    .join("");
  return html || emptyState("⑂", "lane이 연 PR이 없어요.");
}

/** The list pane: tabs, then the work rows (with the My-turn filter), the missions, the PRs lanes opened, or the backlog. */
export function listPane(
  rows: Row[],
  s: {
    projects: ProjectGroup[];
    checks: Ask[];
    missions: Mission[];
    cards: Record<string, MissionCard>;
    avatars: Record<string, string>;
    agents: AgentActivity[];
    links?: LinksRead;
    live?: LiveState | null;
    timelines?: Timeline[] | null;
  } & { [K in (typeof RENDERED)[number]]?: string },
  v: View,
  now: number,
  selected: string | null,
  token: string | null = null,
): [tabs: string, body: string] {
  const { projects } = s;
  const prCount = rows.reduce((n, r) => n + (r.kind === "lane" ? r.prs.length : 0), 0);
  const backlogCount = projects.reduce((n, g) => n + g.backlog.length, 0);
  // The 문서 and 아이디어 tabs' p and d (a filter, an open item) mean nothing on another tab, nor theirs on them.
  const own = (t: Tab): boolean => t === "docs" || t === "ideas" || t === "plan" || t === "ledger" || t === "office";
  const clear = (t: Tab): Partial<View> => (own(t) || own(v.tab) ? { p: null, d: null } : {});
  const tab = (t: Tab, n: number): string =>
    `<a class="tab${v.tab === t ? " on" : ""}" href="${esc(hrefOf(v, { tab: t, f: "all", proj: null, ...clear(t) }))}">${TAB_LABELS[t]}${n ? ` ${n}` : ""}</a>`;
  const folded = new Set(s.checks.filter((a) => foldedAsk(a, now)).map((a) => `ask:${a.id}`));
  const stale = (r: Row): boolean => r.kind === "ask" && folded.has(r.id);
  const body =
    v.tab === "asks"
      ? asksTab(s.checks, now, token, v.proj ?? null, (proj) => hrefOf(v, { proj }))
      : v.tab === "live"
        ? liveTab(s.live ?? null, s.avatars, now)
        : v.tab === "office"
          ? officeNav(s.live ?? null, s.checks)
          : v.tab === "timeline"
            ? timelineTab(s.timelines ?? [])
            : (RENDERED as readonly Tab[]).includes(v.tab)
              ? (s[v.tab as (typeof RENDERED)[number]] ?? "")
              : v.tab === "agent"
                ? agentsTab(s.agents, s.avatars, now)
                : v.tab === "mission"
                  ? missionTab(s.missions, v, now)
                  : v.tab === "pr"
                    ? prTab(rows, v, now, selected)
                    : v.tab === "backlog"
                      ? backlogTab(projects)
                      : v.tab === "map"
                        ? linksList(s.links ?? null, s.avatars)
                        : workTab(rows, v, (over) => hrefOf(v, over), now, selected, s.cards, s.avatars, stale);
  const active = s.missions.filter((m) => m.status !== "완료").length;
  const busy = s.agents.filter((a) => a.state === "working").length;
  const fresh = s.checks.filter((a) => !foldedAsk(a, now)).length;
  const counts: Partial<Record<Tab, number>> = {
    asks: fresh,
    agent: busy,
    mission: active,
    pr: prCount,
    backlog: backlogCount,
  };
  return [tabBars(v.tab, (t) => tab(t, counts[t] ?? 0)), body];
}
