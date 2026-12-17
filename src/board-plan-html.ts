import { DAY_MAX, dayTotals, PALETTE, type Plan, type PlanProject, weekDays } from "./board-plan.ts";
import { esc, form } from "./board-thread-html.ts";

/**
 * The 계획 tab, drawn as the approved block plan mock (block-plan-1217): days across, projects down in priority order
 * (a thick line over 1위), a block as high as its focus, ◆ on a project's 끝 날짜 and each day's total under /4.
 * A phone shows the pane under the list like the 아이디어 tab; plan.js adds the long-press drag and the week swipe.
 */
export const PLAN_STYLE = `@media (max-width:767px){body:not(.has-c) .app.pl .pane{display:flex;min-height:0}}.app.pl .pane{padding:12px 8px}
.plh{display:flex;align-items:center;gap:8px;margin:0 0 10px}.plh b{flex:1;text-align:center}.plh a{min-height:40px;line-height:40px;padding:0 12px;border:1px solid #ddd6c7;border-radius:var(--r-sm);color:var(--text)}
.plw{overflow-x:auto}.plt{border-collapse:collapse;width:100%;min-width:340px;font-family:"Noto Sans KR",sans-serif}.plt fieldset{border:0;margin:0;padding:0}
.plt th{font-size:var(--fs-xs);font-weight:600;padding:4px 1px;color:#55524b}
.plt td{height:64px;border:1px solid #ddd6c7;position:relative;background:#fffdf8;vertical-align:bottom;padding:0}
.plt td.n{width:190px;font-size:var(--fs-sm);font-weight:700;padding-left:6px;vertical-align:middle;background:transparent;border:0;white-space:nowrap;touch-action:pan-x}
.plt td.n a{color:var(--text);-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}.plt td.n a span{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px}
.plt tr.top td{border-top:3px solid #1f1d1a}.plt tr.drag{opacity:.5}
.plt .pc{position:absolute;inset:0;width:100%;height:100%;padding:0;border:0;background:none;cursor:pointer}
.plt .b{position:absolute;left:4px;right:4px;bottom:4px;border-radius:5px;max-height:calc(100% - 8px)}
.plt .end{position:absolute;top:0;right:3px;color:#dc2626;font-style:normal;font-size:18px}
.plt td.t{height:auto;font-size:var(--fs-sm);text-align:center;padding:6px 2px;font-weight:700}.plt td.over{color:#dc2626;background:#fee2e2}
.plt .pud{display:inline-flex;gap:2px;margin-left:4px;vertical-align:middle}.pud form{display:inline}.pud button{min-width:28px;min-height:28px;padding:0}
@media (max-width:767px){.plt{table-layout:fixed;min-width:0}.plt th:first-child{width:84px}.plt th{font-size:11px}.plt td{height:48px;overflow:hidden}.plt .pc{min-width:0}.plt td.n{width:84px;padding-left:2px;font-size:12px;letter-spacing:-.3px}.plt td.n a{display:block;overflow:hidden;text-overflow:ellipsis}.plt td.n a span{width:8px;height:8px;margin-right:3px}.plt .pud,.plt .ov{display:none}.plt .end{font-size:14px;right:1px}}
.plg{margin-top:16px;font-size:var(--fs-sm);line-height:1.8;background:#fff;color:#1f1d1a;border-radius:var(--r);padding:12px 14px}.plg .k{display:inline-block;width:16px;background:#94a3b8;border-radius:3px;vertical-align:bottom;margin-right:4px}
.ple{margin:12px 0;padding:12px;border:1px solid #ddd6c7;border-radius:var(--r);background:#fffdf8;color:#1f1d1a}.ple label{display:block;margin:6px 0 2px;font-size:var(--fs-sm)}
.ple input,.ple select{width:100%;box-sizing:border-box;min-height:40px;padding:6px 8px;border:1px solid #ddd6c7;border-radius:var(--r-sm);font:inherit}.ple button{margin-top:10px;min-height:44px}
.plq{display:flex;gap:6px;margin:4px 6px 10px}.plq input{flex:1;min-width:0;min-height:44px;padding:8px 10px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--bg);color:var(--text);font:inherit}`;

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const label = (d: string): string =>
  `${Number(d.slice(5, 7))}/${Number(d.slice(8))} ${WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]}`;
const hrefOf = (w: number, d: string | null = null): string =>
  `/?tab=plan${w ? `&amp;p=${w}` : ""}${d ? `&amp;d=${esc(d)}` : ""}`;
const HEIGHT: Record<number, string> = { 1: "25%", 2: "50%", 4: "100%" };
const colors = (pick: string): string =>
  PALETTE.map(
    (c, i) => `<option value="${c}" style="color:${c}"${c === pick ? " selected" : ""}>● 색 ${i + 1}</option>`,
  ).join("");

/** The left column under the tabs: one line that adds a project at the bottom (the next mock color). */
export function planTab(plan: Plan, token: string | null): string {
  const color = PALETTE[plan.projects.length % PALETTE.length];
  return form(
    "/plan",
    token,
    `<input type="hidden" name="action" value="add"><input type="hidden" name="color" value="${color}"><div class="plq"><input name="name" maxlength="40" required placeholder="새 프로젝트 이름" aria-label="새 프로젝트"><button class="primary">추가</button></div>`,
  );
}

function row(p: PlanProject, i: number, plan: Plan, days: string[], w: number, token: string | null): string {
  const hidden = `<input type="hidden" name="id" value="${esc(p.id)}"><input type="hidden" name="w" value="${w}">`;
  const step = (to: number, sign: string, aria: string): string =>
    to < 0 || to >= plan.projects.length
      ? ""
      : form(
          "/plan",
          token,
          `${hidden}<input type="hidden" name="action" value="move"><input type="hidden" name="to" value="${to}"><button aria-label="${aria}">${sign}</button>`,
        );
  const cells = days
    .map((d) => {
      const n = plan.cells[`${p.id}:${d}`] ?? 0;
      const block = n ? `<div class="b" style="height:${HEIGHT[n]};background:${p.color}"></div>` : "";
      const end = p.end === d ? '<i class="end">◆</i>' : "";
      return `<td>${form(
        "/plan",
        token,
        `${hidden}<input type="hidden" name="action" value="cycle"><input type="hidden" name="day" value="${d}"><button class="pc" aria-label="${esc(p.name)} ${label(d)} 블록 ${n}">${block}${end}</button>`,
      )}</td>`;
    })
    .join("");
  return `<tr${i === 0 ? ' class="top"' : ""} data-id="${esc(p.id)}"><td class="n"><a href="${hrefOf(w, p.id)}" draggable="false"><span style="background:${p.color}"></span>${i + 1}. ${esc(p.name)}</a><span class="pud">${step(i - 1, "▲", "위로")}${step(i + 1, "▼", "아래로")}</span></td>${cells}</tr>`;
}

/** The open project's name, color and 끝 날짜, and its removal. */
function editor(p: PlanProject, w: number, token: string | null): string {
  const hidden = `<input type="hidden" name="id" value="${esc(p.id)}"><input type="hidden" name="w" value="${w}">`;
  return `<div class="ple">${form(
    "/plan",
    token,
    `${hidden}<input type="hidden" name="action" value="edit"><b>${esc(p.name)}</b>` +
      `<label>이름<input name="name" maxlength="40" required value="${esc(p.name)}"></label>` +
      `<label>색<select name="color">${colors(p.color)}</select></label>` +
      `<label>◆ 끝 날짜<input name="end" type="date" value="${esc(p.end ?? "")}"></label>` +
      `<button class="primary">저장</button> <a href="${hrefOf(w)}">닫기</a>`,
  )}${form("/plan", token, `${hidden}<input type="hidden" name="action" value="remove"><button>프로젝트 지우기</button>`)}</div>`;
}

/** The pane: week `w` (0: from today, KST) of the plan; `open` (the view's `d`) is the project being edited. */
export function planPane(plan: Plan, w: number, open: string | null, token: string | null, now: number): string {
  const days = weekDays(now, w);
  const totals = dayTotals(plan, days)
    .map((n) => (n > DAY_MAX ? `<td class="t over">${n}<span class="ov"> 넘침</span></td>` : `<td class="t">${n}</td>`))
    .join("");
  const head = `<tr><th></th>${days.map((d) => `<th>${label(d)}</th>`).join("")}</tr>`;
  const rows = plan.projects.map((p, i) => row(p, i, plan, days, w, token)).join("");
  const picked = plan.projects.find((p) => p.id === open);
  const legend =
    '<div class="plg"><b>집중도(블록 높이)</b> &nbsp; <span class="k" style="height:8px"></span>1 잠깐 &nbsp; <span class="k" style="height:16px"></span>2 반나절 &nbsp; <span class="k" style="height:30px"></span>4 딥워크<br>' +
    "<b>우선순위</b> 위에서부터. 1위 줄 위에 굵은 선 &nbsp;·&nbsp; <b>색</b> 프로젝트마다 하나<br><b>하루 합계</b> 4칸 넘으면 빨갛게 → 그날은 하나 빼기</div>";
  return (
    `<nav class="plh" aria-label="주"><a href="${hrefOf(w - 1)}" data-swipe="prev">◀ 이전 주</a><b>${label(days[0] ?? "")} – ${label(days[6] ?? "")}</b><a href="${hrefOf(w + 1)}" data-swipe="next">다음 주 ▶</a></nav>` +
    `${picked ? editor(picked, w, token) : ""}<div class="plw"><table class="plt" data-w="${w}" data-csrf="${esc(token ?? "")}">${head}${rows}` +
    `<tr><td class="n" style="color:#6b665c">하루 합계 /4</td>${totals}</tr></table></div>${legend}<script src="/plan.js" defer></script>`
  );
}
