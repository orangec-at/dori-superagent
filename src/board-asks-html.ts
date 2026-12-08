import type { Ask } from "./asks.ts";
import { askTime, byPerson, byProject, kstStamp } from "./board-asks.ts";
import { ago, askCard, esc } from "./board-thread-html.ts";

/** When the ask came in, as the KST clock and how long ago; empty when its file has no readable time. */
export const askWhen = (a: Ask, now: number): string => {
  const at = askTime(a);
  return at === undefined ? "" : `${kstStamp(at)} · ${ago(now, at)}`;
};

const DAY = 86_400_000;
/** How many asks 오늘 볼 것 shows at most. */
export const TODAY_MAX = 5;

/**
 * One person's asks (newest first) split for the tab: `today` the asks that block work, then the newest that came in
 * within a day, at most TODAY_MAX; `rest` the others, by project (see byProject), each split into `recent` and `old` (over 7 days).
 */
export function tidyAsks(
  list: Ask[],
  now: number,
): { today: Ask[]; rest: { project: string; recent: Ask[]; old: Ask[] }[] } {
  const age = (a: Ask): number => now - (askTime(a) ?? -Infinity);
  const today = [...list.filter((a) => a.blocks), ...list.filter((a) => !a.blocks && age(a) <= DAY)].slice(
    0,
    TODAY_MAX,
  );
  const rest = byProject(list.filter((a) => !today.includes(a))).map((g) => ({
    project: g.project,
    recent: g.asks.filter((a) => askTime(a) === undefined || age(a) <= 7 * DAY),
    old: g.asks.filter((a) => askTime(a) !== undefined && age(a) > 7 * DAY),
  }));
  return { today, rest };
}

/**
 * The 확인 필요 tab: a row of project sub tabs (전체, then each project in byProject order, 기타 last, each with its open
 * asks; `proj` picks one, an unknown name shows 전체), then the picked asks grouped by who answers them, then by project
 * (see byProject), newest first. In each person's section 오늘 볼 것 (tidyAsks) comes first, open, then one folded group per
 * project with its count, its asks over 7 days folded again under 오래된 것. jaeil's cards keep the board's answer buttons (POST /decide, as in the lead's record);
 * bokyung's are read only, answered on Slack and closed by the lead.
 */
export function asksTab(
  checks: Ask[],
  now: number,
  token: string | null,
  proj: string | null,
  hrefFor: (proj: string | null) => string,
): string {
  const projects = byProject(checks);
  const picked = projects.find((g) => g.project === proj) ?? null;
  const sub = (p: string | null, label: string, n: number): string =>
    `<a class="tab${(picked?.project ?? null) === p ? " on" : ""}" href="${esc(hrefFor(p))}">${esc(label)} ${n}</a>`;
  const subTabs = checks.length
    ? `<nav class="tabs ptabs" aria-label="프로젝트">${sub(null, "전체", checks.length)}${projects.map((g) => sub(g.project, g.project, g.asks.length)).join("")}</nav>`
    : "";
  const groups = byPerson(picked?.asks ?? checks).map(({ who, label, asks }) => {
    const note =
      who === "jaeil"
        ? ""
        : `<p class="note">${label} 항목은 보드에서 답하지 않아요. Slack으로 답을 받고 도리도라가 닫아요.</p>`;
    const card = (a: Ask): string => askCard(a, now, token, who === "jaeil", askWhen(a, now), true);
    const { today, rest } = tidyAsks(asks, now);
    const top = today.length
      ? `<h4 class="proj-sec today">오늘 볼 것 <span>${today.length}</span></h4>${today.map(card).join("")}`
      : "";
    const folded = rest
      .map(
        (g) =>
          `<details class="pgrp"><summary class="proj-sec">${esc(g.project)} <span>${g.recent.length + g.old.length}</span></summary>` +
          g.recent.map(card).join("") +
          (g.old.length
            ? `<details class="pgrp old"><summary class="proj-sec">오래된 것 <span>${g.old.length}</span></summary>${g.old.map(card).join("")}</details>`
            : "") +
          "</details>",
      )
      .join("");
    const cards = asks.length ? top + folded : `<p class="note">지금은 ${label} 확인이 필요한 항목이 없어요.</p>`;
    return `<section class="asks" id="for-${who}"><h3 class="sec"><span class="needs">${label} <span>${asks.length}</span></span></h3>${note}${cards}</section>`;
  });
  return subTabs + groups.join("");
}
