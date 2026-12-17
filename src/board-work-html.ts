import { rowAvatar, strip } from "./board-detail-html.ts";
import type { Filter, View } from "./board-list-html.ts";
import { rowMission } from "./board-mission-html.ts";
import type { MissionCard } from "./board-mission-types.ts";
import type { Row, Section } from "./board-status.ts";
import { ago, emptyState, esc } from "./board-thread-html.ts";

/** An item of the operator's turn older than this folds into 묵은 것. */
export const TURN_STALE_MS = 7 * 86_400_000;

const SECTIONS: [Section, string][] = [
  ["needs", "재일 님 차례"],
  ["unread", "새 결과"],
  ["working", "작업 중"],
  ["revisit", "다시 볼 것"],
  ["idle", "쉬는 중"],
];

const rowTarget = (r: Row): string => (r.kind === "ask" ? "lead" : r.id);

function rowLink(
  r: Row,
  href: (over: Partial<View>) => string,
  now: number,
  selected: string | null,
  imgs: Record<string, string>,
  card?: MissionCard,
): string {
  const target = rowTarget(r);
  const anchor = r.kind === "ask" ? `#${esc(r.id.replace(":", "-"))}` : "";
  return `<a class="row${target === selected && r.kind !== "ask" ? " on" : ""}" href="${esc(href({ c: target, m: null }))}${anchor}">${rowAvatar(r, imgs)}<span class="rb">
<span class="rt"><b>${esc(r.title)}</b>${r.prs[0] ? `<span class="pr">⑂ #${r.prs[0].num}</span>` : ""}<span class="ago">${r.at ? ago(now, r.at) : ""}</span></span>
<span class="rs"><span class="proj">${esc(r.project)}</span> <span class="w s-${r.section}">${esc(r.word)}</span> · ${esc(r.line)}</span>${rowMission(card)}</span></a>`;
}

export function workTab(
  rows: Row[],
  v: View,
  href: (over: Partial<View>) => string,
  now: number,
  selected: string | null,
  cards: Record<string, MissionCard>,
  imgs: Record<string, string>,
  blocking: ReadonlySet<string> = new Set(),
): string {
  const [lead, ...rest] = rows;
  const stale = (r: Row): boolean =>
    r.section === "needs" && !blocking.has(r.id) && r.at !== null && now - r.at > TURN_STALE_MS;
  const old = rest.filter(stale);
  const mine = rest.filter((r) => r.section === "needs" && !stale(r));
  const working = rest.filter((r) => r.section === "working");
  const chip = (f: Filter, label: string, n: number): string =>
    `<a class="chip${v.f === f ? " on" : ""}${f === "mine" && n ? " hot" : ""}" href="${esc(href({ f }))}">${label} ${n}</a>`;
  const chips = `<nav class="chips">${chip("all", "전체", rest.length)}${chip("mine", "내 차례", mine.length)}${chip("working", "작업 중", working.length)}</nav>`;
  const shown = (v.f === "mine" ? mine : v.f === "working" ? working : rest).filter((r) => !stale(r));
  const sections = SECTIONS.map(([s, label]) => {
    const list = shown.filter((r) => r.section === s);
    if (!list.length) return "";
    const head = `<span class="${s === "needs" ? "needs" : ""}">${label} <span>${list.length}</span></span>`;
    const links = list.map((r) => rowLink(r, href, now, selected, imgs, cards[r.id])).join("");
    return s === "idle"
      ? `<details class="sec"><summary>${head}</summary>${links}</details>`
      : `<h3 class="sec">${head}</h3>${links}`;
  }).join("");
  const folded =
    old.length && v.f !== "working"
      ? `<details class="sec"><summary><span>묵은 것 <span>${old.length}</span> · 7일 넘음</span></summary>${old.map((r) => rowLink(r, href, now, selected, imgs, cards[r.id])).join("")}</details>`
      : "";
  const empty = v.f === "mine" && !mine.length ? emptyState("✅", "지금은 재일 님 차례가 없어요.") : "";
  return `${strip(rows, (c) => href({ c, m: null }), imgs)}${chips}${lead ? rowLink(lead, href, now, selected, imgs) : ""}${sections}${folded}${empty}`;
}
