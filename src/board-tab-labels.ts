import type { Tab } from "./board-list-html.ts";

/** Each tab's name, in the order the tab bar shows them; the page title names the open tab with it. */
export const TAB_LABELS: Record<Tab, string> = {
  work: "작업",
  asks: "확인 필요",
  live: "지금",
  office: "사무실",
  timeline: "드로우하타 일정",
  agent: "에이전트",
  proj: "프로젝트",
  chan: "채널",
  mission: "미션",
  pr: "PR",
  backlog: "백로그",
  map: "연결",
  coupas: "쿠파스",
  sheets: "시트",
  docs: "문서",
  ideas: "아이디어",
  plan: "계획",
  ledger: "장부",
  vault: "옵시디언",
  machines: "머신",
};
