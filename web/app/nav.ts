/** The rail's four groups and the tabs each one lists (docs/design/board-app.md 2.2): every board tab once. */
export const GROUPS = [
  {
    key: "now",
    label: "지금",
    icon: "●",
    tabs: [
      ["asks", "확인 필요"],
      ["live", "지금"],
      ["office", "사무실"],
      ["work", "작업"],
    ],
  },
  {
    key: "run",
    label: "돌아가는 것",
    icon: "▶",
    tabs: [
      ["mission", "미션"],
      ["agent", "에이전트"],
      ["pr", "PR"],
      ["proj", "프로젝트"],
      ["chan", "채널"],
      ["machines", "머신"],
    ],
  },
  {
    key: "pile",
    label: "쌓인 일",
    icon: "▤",
    tabs: [
      ["backlog", "백로그"],
      ["plan", "계획"],
      ["ideas", "아이디어"],
      ["coupas", "쿠파스"],
      ["sheets", "시트"],
    ],
  },
  {
    key: "log",
    label: "기록",
    icon: "✎",
    tabs: [
      ["docs", "문서"],
      ["ledger", "장부"],
      ["timeline", "드로우하타 일정"],
      ["map", "연결"],
      ["vault", "옵시디언"],
    ],
  },
] as const;

export type Group = (typeof GROUPS)[number];

/** Where an /app path points: the group, the tab and the open item (a document id), the first tab of a group by default. */
export type Route = { group: Group; tab: string; item: string | null };

const decoded = (s: string): string | null => {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
};

export function routeOf(path: string): Route {
  const [, , g, t, item] = path.split("/");
  const group = GROUPS.find((x) => x.key === g) ?? GROUPS[3];
  const tab = group.tabs.find(([k]) => k === t)?.[0] ?? group.tabs[0][0];
  return { group, tab, item: item ? decoded(item) : null };
}

export const pathOf = (group: string, tab: string, item: string | null = null): string =>
  `/app/${group}/${tab}${item ? `/${encodeURIComponent(item)}` : ""}`;
