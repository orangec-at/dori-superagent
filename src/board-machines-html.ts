import type { MachineState, MachinesFile } from "./machines-collect.ts";
import type { Power } from "./machines.ts";
import { sizeText, specLine } from "./machines-spec.ts";
import { ago, esc } from "./board-thread-html.ts";

/** The 머신 tab: a card per computer, one per line on a phone, a grid on a desktop's pane. `.mc` is the 사무실 tab's. */
export const MACHINES_STYLE = `.mcs{display:grid;gap:var(--sp-3);grid-template-columns:minmax(0,1fr);padding:0 var(--sp-1)}
.mcd{width:100%;max-width:1280px;margin:0 auto;padding:var(--sp-4)}.mcd .mcs{grid-template-columns:repeat(auto-fill,minmax(280px,1fr));padding:0}
.mca{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);padding:var(--sp-3) var(--sp-4);box-shadow:var(--sh-1);min-width:0}
.mca.off{border-color:color-mix(in srgb,var(--needs) 45%,var(--line))}.mca header{display:flex;align-items:baseline;gap:var(--sp-2)}
.mca header b{font-size:var(--fs-md);font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mch{margin:2px 0 0;font-size:var(--fs-sm);word-break:keep-all;overflow-wrap:anywhere}.mcm{margin:2px 0 var(--sp-2);color:var(--muted);font-size:var(--fs-sm)}.mcb{display:grid;grid-template-columns:52px minmax(0,1fr) auto;gap:var(--sp-2);align-items:center;font-size:var(--fs-xs);color:var(--muted);margin:5px 0}
.mcb i{height:8px;border-radius:var(--r-pill);background:var(--on);overflow:hidden}.mcb i::before{content:"";display:block;height:100%;width:var(--v);background:var(--blue);border-radius:inherit}
.mcb i.hot::before{background:var(--needs)}.mcb i.bad::before{background:var(--red)}.mcb em{font-style:normal;color:var(--text);white-space:nowrap}
.mcp{margin:var(--sp-2) 0 0;font-size:var(--fs-sm)}.mcp b{font-weight:600}.mcp .low{color:var(--red)}.mcp span{color:var(--muted)}`;

/** A collection older than this means the timer stopped: the tab says so above the cards. */
const STALE_MS = 5 * 60_000;
const EMPTY = `<p class="note">머신 상태가 아직 없어요. <code>dori machines collect</code> 가 DORI_HOME/state/machines.json 을 써요(docs/machines.md).</p>`;

const span = (s: number): string => {
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}분` : m < 1440 ? `${Math.floor(m / 60)}시간` : `${Math.floor(m / 1440)}일`;
};
const hm = (minutes: number): string =>
  minutes >= 60 ? `${Math.floor(minutes / 60)}시간 ${minutes % 60}분` : `${minutes}분`;

/** A usage bar: its label, the % (0..100), how hot it runs and the words beside it. */
export type MachineBar = { label: string; v: number; tone: "" | "hot" | "bad"; text: string };
/** The battery line: the bold part ("🔋 80%" or 배터리 없음), whether it is low, and the rest after a dot. */
export type MachinePower = { bold: string; low: boolean; rest: string };
/** What a computer's card shows, as words: the 머신 tab draws it as HTML here, the /app shell as its own card. */
export type MachineFacts = {
  name: string;
  up: boolean;
  seen: string;
  hw: string;
  meta: string;
  bars: MachineBar[];
  power: MachinePower | null;
};

function bar(label: string, value: number, text: string): MachineBar {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return { label, v, tone: v >= 90 ? "bad" : v >= 75 ? "hot" : "", text };
}
const barHtml = (b: MachineBar): string =>
  `<div class="mcb"><span>${b.label}</span><i${b.tone ? ` class="${b.tone}"` : ""} style="--v:${b.v}%" role="img" aria-label="${b.label} ${b.v}%"></i><em>${esc(b.text)}</em></div>`;

/** A memory or disk bar's words: what is left of the total; a machines.json from before that was read says the %. */
const left = (pct: number, free: number | null | undefined, total: number | null | undefined, up = false): string =>
  free != null && total ? `남은 ${sizeText(free)} / ${sizeText(total, up)}` : `${pct}%`;

/** The battery line: its %, what powers the computer now, and the time left (to empty, or to full while charging). */
function power(battery: boolean, p: Power | null | undefined): MachinePower | null {
  if (!p) return null;
  if (!battery || p.pct === null)
    return { bold: "배터리 없음", low: false, rest: p.ac === false ? "전원 확인 필요" : "전원 연결" };
  const word = p.charging
    ? "충전 중"
    : p.ac === true
      ? "충전기 연결됨"
      : p.ac === false
        ? "배터리로 돌아가는 중 · 충전기 없음"
        : "충전기 모름";
  const left =
    p.minutes === null
      ? ""
      : p.charging
        ? ` · 다 차기까지 ${hm(p.minutes)}`
        : p.ac === false
          ? ` · 남은 시간 ${hm(p.minutes)}`
          : "";
  return { bold: `🔋 ${p.pct}%`, low: p.ac === false && p.pct < 20, rest: `${word}${left}` };
}

export function machineFacts(m: MachineState, now: number): MachineFacts {
  const r = m.reading;
  const when = m.up
    ? `확인 ${ago(now, m.checkedAt)}`
    : m.seenAt
      ? `마지막으로 보인 때 ${ago(now, m.seenAt)}`
      : "보인 적 없음";
  const meta = [
    when,
    ...(r?.uptimeS != null ? [`켜진 지 ${span(r.uptimeS)}`] : []),
    ...(r?.cpus && !m.spec?.cores && !m.spec?.threads ? [`코어 ${r.cpus}`] : []),
    ...(m.kind === "ping" && m.up ? ["tailscale 로만 확인"] : []),
  ].join(" · ");
  const bars = r
    ? [
        ...(r.load && r.cpus
          ? [bar("load", (r.load[0] / r.cpus) * 100, r.load.map((x) => x.toFixed(2)).join(" / "))]
          : []),
        ...(r.memPct !== null ? [bar("메모리", r.memPct, left(r.memPct, r.memFreeBytes, m.spec?.memBytes, true))] : []),
        ...(r.diskPct !== null ? [bar("디스크", r.diskPct, left(r.diskPct, r.diskFreeBytes, m.spec?.diskBytes))] : []),
      ]
    : [];
  return {
    name: m.name,
    up: m.up,
    seen: m.up ? "켜짐" : `안 보임${m.misses > 1 ? ` ${m.misses}번째` : ""}`,
    // What was read wins; board.json's `spec` is only for a computer nothing could be read from (a ping entry).
    hw: m.spec ? specLine(m.spec) : (m.specNote ?? ""),
    meta,
    bars,
    power: m.up ? power(m.battery, r?.power) : null,
  };
}

function card(m: MachineState, now: number): string {
  const f = machineFacts(m, now);
  const p = f.power;
  return (
    `<article class="mca${f.up ? "" : " off"}" id="mc-${esc(f.name)}"><header><b>${esc(f.name)}</b><span class="ast ${f.up ? "l-done" : "l-unknown"}">${f.seen}</span></header>` +
    `${f.hw ? `<p class="mch">${esc(f.hw)}</p>` : ""}<p class="mcm">${esc(f.meta)}</p>${f.bars.map(barHtml).join("")}` +
    `${p ? `<p class="mcp"><b${p.low ? ' class="low"' : ""}>${p.bold}</b> <span>· ${p.rest}</span></p>` : ""}</article>`
  );
}

/** The line above the cards when the timer looks stopped, or null. */
export const machinesStale = (f: MachinesFile, now: number): string | null =>
  now - f.at > STALE_MS ? `마지막 수집이 ${ago(now, f.at)}이에요. 타이머가 멈췄을 수 있어요.` : null;

function cards(f: MachinesFile | null, now: number): string {
  if (!f || f.machines.length === 0) return EMPTY;
  const late = machinesStale(f, now);
  const stale = late ? `<p class="note">${late}</p>` : "";
  const up = f.machines.filter((m) => m.up).length;
  return `${stale}<h3 class="sec"><span>머신 ${f.machines.length} · 켜짐 ${up}</span></h3><div class="mcs">${f.machines.map((m) => card(m, now)).join("")}</div>`;
}

/** The list body (a phone shows only this). */
export const machinesTab = (f: MachinesFile | null, now: number): string => cards(f, now);
/** The pane beside the list on a desktop: the same cards in a grid. */
export const machinesPane = (f: MachinesFile | null, now: number): string => `<div class="mcd">${cards(f, now)}</div>`;
