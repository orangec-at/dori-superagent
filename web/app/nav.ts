/** The rail's four groups and the tabs each one lists (docs/design/board-app.md 2.2): every board tab once. */
export const GROUPS = [
  {
    key: "now",
    label: "지금",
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
    tabs: [
      ["docs", "문서"],
      ["sian", "시안판"],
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

/** The old board's tabs that have moved here, with the query keys each keeps (docs/design/board-app.md 2.1). */
const MOVED: Record<string, [path: string, keys: string[]]> = {
  asks: [pathOf("now", "asks"), ["proj"]],
  live: [pathOf("now", "live"), []],
  office: [pathOf("now", "office"), ["by", "d"]],
  work: [pathOf("now", "work"), ["f"]],
  mission: [pathOf("run", "mission"), ["m"]],
  agent: [pathOf("run", "agent"), []],
  pr: [pathOf("run", "pr"), []],
  proj: [pathOf("run", "proj"), ["p", "k"]],
  chan: [pathOf("run", "chan"), ["d"]],
  backlog: [pathOf("pile", "backlog"), []],
  plan: [pathOf("pile", "plan"), ["p", "d"]],
  coupas: [pathOf("pile", "coupas"), []],
  ideas: [pathOf("pile", "ideas"), ["p"]],
};

/**
 * Where one of the old board's links (`/?tab=…`, `/?c=`, `/?m=`) points here: an open row goes to its conversation on
 * 작업, an open mission to 미션, else the link's tab when it has moved (its keys and hash kept); null for any other link.
 */
export function appHref(href: string): string | null {
  if (href !== "/" && !href.startsWith("/?") && !href.startsWith("/#")) return null;
  const [q = "", hash] = href.slice(1).replace(/^\?/, "").split("#");
  const p = new URLSearchParams(q);
  // An idea card's editor (`d`) has not moved here yet (docs/design/board-app.md 3-7): it opens on the old board.
  if (p.get("tab") === "ideas" && p.get("d")) return null;
  const to = p.get("c") ? MOVED["work"] : p.get("m") ? MOVED["mission"] : MOVED[p.get("tab") ?? "work"];
  if (!to) return null;
  const [path, keys] = to;
  const o = new URLSearchParams();
  for (const k of p.get("c") ? ["f", "c"] : keys) {
    const x = p.get(k);
    if (x && !(k === "f" && x === "all") && !(k === "k" && x === "all")) o.set(k, x);
  }
  const s = o.toString();
  return `${path}${s ? `?${s}` : ""}${hash ? `#${hash}` : ""}`;
}
