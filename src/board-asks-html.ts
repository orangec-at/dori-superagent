import type { Ask } from "./asks.ts";
import { askTime, byPerson, byProject, KST, kstStamp, NO_PROJECT } from "./board-asks.ts";
import { ago, askCard, emptyState, esc, firstSentence } from "./board-thread-html.ts";

/** When the ask came in, as the KST clock and how long ago; empty when its file has no readable time. */
export const askWhen = (a: Ask, now: number): string => {
  const at = askTime(a);
  return at === undefined ? "" : `${kstStamp(at)} · ${ago(now, at)}`;
};

const DAY = 86_400_000;
/** Whole KST days from the ask's day to now's; undefined when it has no readable time. */
const daysOld = (a: Ask, now: number): number | undefined => {
  const at = askTime(a);
  return at === undefined ? undefined : Math.floor((now + KST) / DAY) - Math.floor((at + KST) / DAY);
};
/** The age column: 오늘, else N일; empty with no readable time. */
export const ageLabel = (a: Ask, now: number): string => {
  const d = daysOld(a, now);
  return d === undefined ? "" : d <= 0 ? "오늘" : `${d}일`;
};

/**
 * The order to decide in: the asks that block work, then the ones that came in today (KST), newest first, then the
 * rest oldest first, an ask with no readable time last.
 */
export function decideOrder(list: Ask[], now: number): Ask[] {
  const t = (a: Ask): number => askTime(a) ?? Infinity;
  const blocks = list.filter((a) => a.blocks);
  const today = list.filter((a) => !a.blocks && (daysOld(a, now) ?? 1) <= 0);
  const rest = list
    .filter((a) => !blocks.includes(a) && !today.includes(a))
    .sort((a, b) => t(a) - t(b) || a.id.localeCompare(b.id));
  return [...blocks, ...today, ...rest];
}

/** The recommended option of an ask, if it names one of its options. */
const recOf = (a: Ask) => a.options.find((o) => o.key === a.recommend);

/** One line of the table: number, area, the question's first sentence, the recommendation and age; opens to the card. */
function row(a: Ask, n: number, card: string, now: number): string {
  const rec = recOf(a);
  return `<details class="arow" data-ask="${esc(a.id)}"${rec ? ` data-rec="${esc(rec.key)}"` : ""}><summary><b class="an">${n}</b><span class="aa">${esc(a.project?.trim() || NO_PROJECT)}</span><span class="aq">${esc(firstSentence(a.question)[0])}</span><span class="ar">${rec ? `${esc(rec.key)}. ${esc(rec.text)}` : "—"}</span><span class="ag">${ageLabel(a, now)}</span></summary>${card}</details>`;
}

/**
 * 전체 추천대로: a button that opens a dialog listing the recommendations it would send for the shown asks of jaeil's
 * that have one, the others counted as skipped; board.js sends each through its card's form, one by one, on 보내기.
 */
function bulk(ordered: Ask[], area: string): string {
  const recs = ordered.filter((a) => recOf(a));
  if (!recs.length) return "";
  const skip = ordered.length - recs.length;
  const items = recs
    .map((a) => `<li>${esc(firstSentence(a.question)[0])} → <b>${esc(`${recOf(a)?.key}. ${recOf(a)?.text}`)}</b></li>`)
    .join("");
  return `<div class="bulk"><button type="button" class="primary" data-bulk="bulk-dlg">전체 추천대로 ${recs.length}</button><p class="bnote" role="status" hidden></p></div>
<dialog id="bulk-dlg" class="bulkd"><form method="dialog"><p class="bq">추천대로 ${recs.length}개 답할까요? (영역: ${esc(area)})</p><ol>${items}</ol>${skip ? `<p class="note">추천이 없는 ${skip}개는 건너뛰어요.</p>` : ""}<div class="buttons"><button value="cancel">취소</button><button class="primary" value="ok">보내기</button></div></form></dialog>`;
}

/**
 * The 확인 필요 tab: a row of area chips (전체, then each project in byProject order, 기타 last, each with its open asks;
 * `proj` picks one, an unknown name shows 전체; board.js remembers the pick), then the picked asks by who answers them,
 * each person's as a numbered table in decideOrder, one line per ask that opens to its card. jaeil's cards keep the
 * board's answer buttons (POST /decide, as in the lead's record) and 전체 추천대로; bokyung's are read only, answered on
 * Slack and closed by the lead.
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
    `<a class="tab${(picked?.project ?? null) === p ? " on" : ""}" href="${esc(hrefFor(p))}" data-area="${esc(p ?? "")}">${esc(label)} ${n}</a>`;
  const subTabs = checks.length
    ? `<nav class="tabs ptabs" aria-label="영역">${sub(null, "전체", checks.length)}${projects.map((g) => sub(g.project, g.project, g.asks.length)).join("")}</nav>`
    : "";
  const groups = byPerson(picked?.asks ?? checks).map(({ who, label, asks }) => {
    const answer = who === "jaeil";
    const note = answer
      ? ""
      : `<p class="note">${label} 항목은 보드에서 답하지 않아요. Slack으로 답을 받고 도리도라가 닫아요.</p>`;
    const isOld = (a: Ask): boolean => !a.blocks && (daysOld(a, now) ?? 0) > 7;
    const ordered = decideOrder(asks, now).filter((a) => !isOld(a));
    const old = decideOrder(asks, now).filter(isOld);
    const table = (list: Ask[], from: number): string =>
      list.map((a, i) => row(a, from + i + 1, askCard(a, now, token, answer, askWhen(a, now), true), now)).join("");
    const folded = old.length
      ? `<details class="astale"><summary>묵은 것 ${old.length} · 7일 넘음</summary><div class="atable">${table(old, ordered.length)}</div></details>`
      : "";
    const cards = asks.length
      ? `${ordered.length ? `<p class="guide">위에서부터 정하면 돼요</p>${answer && token ? bulk([...ordered, ...old], picked?.project ?? "전체") : ""}<div class="atable">${table(ordered, 0)}</div>` : ""}${folded}`
      : emptyState("✅", `지금은 ${label} 확인이 필요한 항목이 없어요.`);
    return `<section class="asks" id="for-${who}"><h3 class="sec"><span class="needs">${label} <span>${ordered.length}</span></span>${old.length ? ` <span>· 묵은 것 ${old.length}</span>` : ""}</h3>${note}${cards}</section>`;
  });
  return subTabs + groups.join("");
}
