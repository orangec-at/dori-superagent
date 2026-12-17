import { esc, emptyState } from "./board-thread-html.ts";
import { dayOf, type Entry, STATUSES, type Status } from "./ledger.ts";

/**
 * The 장부 tab keeps the board's shell: the status counts under the tabs in the left column, the lines grouped by day
 * (today on top) in the pane, and the picked line's details and path beside them on a wide screen. A phone shows the
 * pane under the list, one card per line, the picked line's details above them. Colors are the theme's variables only.
 */
export const LEDGER_STYLE = `@media (max-width:767px){body:not(.has-c) .app.lg .pane{display:flex;min-height:0}}.app.lg .pane{padding-top:12px}
.lgw{display:grid;gap:var(--sp-3);padding:0 var(--sp-3) var(--sp-4)}@media (min-width:1100px){.lgw{grid-template-columns:minmax(0,1fr) 340px;align-items:start}.lgd{order:2;position:sticky;top:12px}}
.lgh{margin:var(--sp-3) 2px var(--sp-2);font-size:var(--fs-md);font-weight:700}.lgh span{margin-left:6px;color:var(--muted);font-size:var(--fs-sm);font-weight:400}
.lgr{display:grid;grid-template-columns:3.4em minmax(0,1fr) minmax(0,15em) 9.5em;gap:var(--sp-2) var(--sp-3);align-items:start;margin:6px 0;padding:10px 12px;border:1px solid var(--line);border-radius:var(--r);background:var(--panel);color:var(--text);box-shadow:var(--sh-1)}
@media (min-width:768px) and (max-width:1599px){.lgr{grid-template-columns:3.4em minmax(0,1fr) auto}.lgr>:nth-child(3){grid-column:2;grid-row:2}}
.lgr{word-break:keep-all;overflow-wrap:anywhere}.lgr.on{border-color:var(--link)}.lgr b{font-weight:600}.lgt{color:var(--muted);font-variant-numeric:tabular-nums}.lgn,.lgo{display:block;color:var(--muted);font-size:var(--fs-sm)}.lgo{color:var(--text)}
.lgl{display:flex;flex-wrap:wrap;gap:6px;font-size:var(--fs-sm)}.lgl span{color:var(--muted)}
@media (max-width:767px){.lgr{grid-template-columns:3em minmax(0,1fr)}.lgr>:nth-child(n+3){grid-column:2}}
.lgs{--c:var(--idle);display:inline-block;padding:2px 9px;border-radius:var(--r-pill);background:color-mix(in srgb,var(--c) 22%,transparent);color:var(--text);font-size:var(--fs-xs);white-space:nowrap}
.lgs.s-working{--c:var(--blue)}.lgs.s-waiting{--c:var(--needs)}.lgs.s-done{--c:var(--green)}.lgs.s-dropped{--c:var(--muted)}
.lgc{display:flex;flex-wrap:wrap;gap:6px;margin:4px 6px 8px}.lgx{margin:0 6px;color:var(--muted);font-size:var(--fs-sm)}
.lgd{padding:var(--sp-3) var(--sp-4);border:1px solid var(--line);border-radius:var(--r);background:var(--panel);box-shadow:var(--sh-1)}.lgd h3{margin:4px 0 10px;font-size:var(--fs-lg)}
.lgd dl{display:grid;grid-template-columns:4.5em minmax(0,1fr);gap:6px 8px;margin:0;overflow-wrap:anywhere}.lgd dt{color:var(--muted)}.lgd dd{margin:0}.lgd ol{margin:6px 0 0;padding-left:20px;color:var(--muted);font-size:var(--fs-sm)}
.lgf summary{cursor:pointer;color:var(--muted)}@media (max-width:1099px){.lgd.auto{display:none}}`;

const KST = 9 * 3_600_000;
const WEEK = "일월화수목금토";
const LABEL = new Map<Status, string>(STATUSES);
const OPEN = (e: Entry): boolean => e.status !== "done" && e.status !== "dropped";
const hm = (iso: string): string => new Date(Date.parse(iso) + KST).toISOString().slice(11, 16);
const pill = (s: Status): string => `<span class="lgs s-${s}">${LABEL.get(s)}</span>`;
const short = (l: string): string =>
  l.replace(/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/(\d+).*$/, "PR #$1").replace(/^https:\/\//, "");
const link = (l: string): string =>
  /^https:\/\/[^\s"'<>]+$/.test(l)
    ? `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer">${esc(short(l))}</a>`
    : `<span>${esc(l)}</span>`;
const hrefOf = (id: string): string => `/?tab=ledger&amp;d=${encodeURIComponent(id)}`;
const by = { lead: "lead", lane: "lane", bot: "봇" } as const;

/** The left column under the tabs: what the tab is and how many lines are in each status. */
export function ledgerTab(entries: Entry[]): string {
  const n = (s: Status): number => entries.filter((e) => e.status === s).length;
  return `<p class="lgx">재일 님 말 하나 = 한 줄. 어디로 갔고 지금 어디쯤인지.</p><div class="lgc">${STATUSES.map(([s, l]) => `<span class="lgs s-${s}">${l} ${n(s)}</span>`).join("")}</div><p class="lgx">lead 가 dori ledger 로 적어요. lane·봇에 맡긴 줄은 그 기록을 따라 저절로 바뀌어요.</p>`;
}

function row(e: Entry, on: boolean): string {
  return (
    `<a class="lgr${on ? " on" : ""}" href="${hrefOf(e.id)}"><span class="lgt">${hm(e.at)}</span>` +
    `<span><b>${esc(e.said)}</b>${e.result ? `<span class="lgn">${esc(e.result)}</span>` : ""}</span>` +
    `<span class="lgo">${esc(e.to || "lead 직접")}${e.links.length ? `<span class="lgn">${e.links.map((l) => esc(short(l))).join(" · ")}</span>` : ""}</span>` +
    `<span>${pill(e.status)}</span></a>`
  );
}

function detail(e: Entry, picked: boolean): string {
  const steps = e.path
    .map((p) => `<li>${hm(p.at)} ${LABEL.get(p.status)} — ${by[p.by]}${p.note ? ` ${esc(p.note)}` : ""}</li>`)
    .join("");
  return (
    `<section class="lgd${picked ? "" : " auto"}" aria-label="고른 줄"><span class="meta">${esc(e.id)} · ${dayOf(e.at).slice(5).replace("-", "/")} ${hm(e.at)} · rev ${e.rev}</span>` +
    `<h3>${esc(e.said)}</h3><dl><dt>상태</dt><dd>${pill(e.status)}</dd><dt>어디로</dt><dd>${esc(e.to || "lead 직접")}</dd>` +
    `<dt>결과</dt><dd>${esc(e.result || "—")}</dd><dt>링크</dt><dd class="lgl">${e.links.map(link).join("") || "—"}</dd>` +
    `${e.lane || e.bot ? `<dt>자동</dt><dd>${e.lane ? `lane ${esc(e.lane)}` : `봇 ${esc(e.bot ?? "")}`} 기록을 따라가요</dd>` : ""}</dl>` +
    `<div class="meta" style="margin-top:12px">지나온 길</div><ol>${steps}</ol></section>`
  );
}

/** The pane: the lines by KST day, today first; a past day with nothing open stays folded. `d` is the picked line. */
export function ledgerPane(entries: Entry[], d: string | null, now: number): string {
  if (entries.length === 0)
    return emptyState("📒", "아직 장부가 비어 있어요.", "lead가 dori ledger add 로 한 줄씩 적어요.");
  const today = dayOf(new Date(now).toISOString());
  const days = [...new Set(entries.map((e) => dayOf(e.at)))].sort().reverse();
  const picked = entries.find((e) => e.id === d);
  const groups = days.map((day) => {
    const list = entries.filter((e) => dayOf(e.at) === day);
    const open = list.filter(OPEN).length;
    const w = WEEK[new Date(`${day}T00:00:00Z`).getUTCDay()];
    const head = `${day === today ? "오늘 " : ""}${day.slice(5).replace("-", "/")} (${w})<span>${list.length}줄 · 열린 것 ${open}</span>`;
    const rows = list.map((e) => row(e, e.id === picked?.id)).join("");
    return day === today || open
      ? `<h2 class="lgh">${head}</h2>${rows}`
      : `<details class="lgf"><summary class="lgh">${head}</summary>${rows}</details>`;
  });
  const shown = picked ?? entries[0];
  return `<div class="lgw">${shown ? detail(shown, shown === picked) : ""}<div>${groups.join("")}</div></div>`;
}
