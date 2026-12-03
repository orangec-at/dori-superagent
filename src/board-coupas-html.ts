import type { CoupasPost, CoupasRead, Posted } from "./board-coupas.ts";
import { esc, form } from "./board-thread-html.ts";
import { linkOf } from "./board-timeline-html.ts";

/** The 쿠파스 tab: a phone gets every card in the list; a desktop gets the cards in the wide pane, the list their heads. */
export const COUPAS_STYLE = `.cpc{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--sh-1);padding:12px;margin:8px 4px 14px}
.thh{align-items:center}.thh b{flex:none}.thh time{flex:1;color:var(--muted);font-size:var(--fs-sm);font-variant-numeric:tabular-nums}.cpc .ast{flex:none}
.thav{flex:none;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;background:var(--bubble);border:1px solid var(--line);font-weight:700;color:var(--muted)}
.cpm{display:block;color:var(--muted);font-size:var(--fs-xs);margin:0 0 0 40px;overflow-wrap:anywhere}
.thw{margin:4px 0 0 15px;padding:0 0 4px 23px;border-left:2px solid transparent}.thw.on{border-left-color:var(--line)}
.thb{margin:4px 0 8px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:var(--fs-md);line-height:1.4}
.thm{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px;margin:0 0 8px}.thm video,.thm img{display:block;max-width:100%;max-height:min(34vh,320px);border-radius:var(--r-sm);border:1px solid var(--line);background:#000}
.thm .cpbtn{flex:none;padding:8px 10px;font-size:var(--fs-sm)}.thy{display:flex;gap:8px;margin:2px 0 0}.thy>div{min-width:0;flex:1}.thy .thb{margin-top:2px}.thy .thh{display:flex;gap:6px}
.thme{font-size:var(--fs-xs);color:var(--muted);border:1px solid var(--line);border-radius:var(--r-xs);padding:0 5px}
.cpk{display:flex;gap:8px;margin:10px 0 0}.cpk .cpf{flex:1;margin:0;position:relative;min-width:0}.cpk .cpq{display:block}
.cpt{position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;opacity:0;pointer-events:none;resize:none}
.cpc button,.cpbtn{min-height:44px;flex:1}.cpbtn{display:inline-flex;align-items:center;justify-content:center;padding:8px 14px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--bubble);color:var(--text)}
.cpc button[data-copy]{position:relative;width:100%;display:inline-flex;align-items:center;justify-content:center;gap:6px;overflow:hidden}
.cpi{position:relative;width:18px;height:18px;flex:none}.cpi svg{position:absolute;inset:0;width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.cpi .ok{color:var(--green);stroke-width:2.4;opacity:0;transform:scale(.4)}.cpr{display:block;height:20px;overflow:hidden}.cpw{display:flex;flex-direction:column}
.cpw b{display:block;height:20px;line-height:20px;font-weight:inherit;white-space:nowrap}.cpw b+b{color:var(--green);font-weight:600}
.cpok{position:absolute;top:100%;left:0;z-index:1;color:var(--green);font-weight:600;font-size:var(--fs-xs);white-space:nowrap;background:var(--panel);border-radius:var(--r-xs);padding:1px 4px}.cpai{margin:8px 0 0}
.cpu{width:100%;min-height:44px;margin:10px 0 8px;padding:8px 10px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--bg);color:var(--text);font:inherit}
.cps{margin:10px 0 0;color:var(--green);font-weight:600;font-size:var(--fs-sm);overflow-wrap:anywhere}.cpd{width:100%;max-width:760px;margin:0 auto;padding:16px}
.cpb{margin:8px 4px 18px}.cpb .sec{margin:0}.cpbo>summary::after{content:"▾";margin-left:6px}.cpbo[open]>summary::after{content:"▴"}.cpbo>summary,.cpbd>summary{cursor:pointer;color:var(--muted);font-size:var(--fs-sm);padding:8px 6px;min-height:44px;display:flex;align-items:center}
.cpbr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 8px;align-items:center;background:var(--panel);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--sh-1);padding:8px;margin:0 0 6px}
.cpbr.today{border:2px solid var(--blue);background:color-mix(in srgb,var(--blue) 8%,var(--panel))}.cpbr.late{border-color:var(--needs)}.cpbr.done .cpbt b{color:var(--muted)}
.cpbt{min-width:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 6px;font-size:var(--fs-sm)}.cpbt time{color:var(--muted);font-size:var(--fs-xs);font-variant-numeric:tabular-nums}.cpbt b{overflow-wrap:anywhere}
.cpl{font-size:var(--fs-xs);font-weight:600;padding:1px 6px;border-radius:var(--r-pill);background:color-mix(in srgb,var(--needs) 18%,transparent);color:var(--needs)}
.cpbf fieldset{border:0;margin:0;padding:0}.cpck{min-height:44px;min-width:64px;padding:6px 10px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--bubble);color:var(--text);font:inherit;font-size:var(--fs-sm)}
.cpck.on{color:var(--green);font-weight:600;border-color:color-mix(in srgb,var(--green) 50%,transparent)}.cpck small{font-weight:400;font-size:var(--fs-xs)}.cpbr .fnote{grid-column:1/-1;margin:0}
@media (min-width:768px){.list .cpc>:not(.thh):not(.cpm){display:none}.list .cpc{padding:8px 12px;margin:6px 4px}.list .cpb{display:none}}`;

const EMPTY = `<p class="note">아직 올릴 글이 없어요.</p>`;
const DAY = 86_400_000;
const KST = 9 * 3_600_000;

/** The KST clock of an ISO time ("11-24 19:22"), or the text as written when it is not a time. */
const kstOf = (iso: string): string => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : new Date(t + KST).toISOString().slice(5, 16).replace("T", " ");
};

/** Today first, then the days to come, then the past ones newest first. */
export function dayOrder(dates: string[], today: string): string[] {
  const days = [...new Set(dates)];
  return [
    ...days.filter((d) => d === today),
    ...days.filter((d) => d > today).sort(),
    ...days.filter((d) => d < today).sort((a, b) => (a < b ? 1 : -1)),
  ];
}

/** The copy icon and the check that takes its place once copied (board.js moves them). */
const COPY_ICON =
  `<span class="cpi" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="3"/>` +
  `<path d="M15.5 8.5V7a2.5 2.5 0 0 0-2.5-2.5H7A2.5 2.5 0 0 0 4.5 7v6A2.5 2.5 0 0 0 7 15.5h1.5"/></svg>` +
  `<svg class="ok" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>`;

/**
 * One of the card's two copy buttons. The text sits in a box kept out of sight that board.js copies; the parser drops
 * a newline right after <textarea>, so one is always written there and the box's value is then the text exactly.
 */
const copyCell = (label: string, text: string): string =>
  `<div class="cpf"><textarea class="cpt" readonly tabindex="-1" aria-hidden="true">\n${esc(text)}</textarea>` +
  `<span class="cpq"><button type="button" data-copy aria-label="${label} 복사">${COPY_ICON}` +
  `<span class="cpr" aria-hidden="true"><span class="cpw"><b>${label} 복사</b><b>복사됨</b></span></span></button><span class="cpok" role="status" hidden></span></span></div>`;

/**
 * One post's line in the upload table: when, title and the upload check, which is the card's POST /coupas (`posted`, then `undo`) as it is. `today` marks it; a past post not yet up is 밀림.
 */
function row(p: CoupasPost, done: Posted | undefined, token: string | null, today: string): string {
  const late = !done && p.date < today;
  const check = done
    ? `<button class="cpck on" name="action" value="undo" aria-label="${esc(p.title)} 업로드 체크 풀기">✓ <small>${esc(kstOf(done.postedAt))}</small></button>`
    : `<button class="cpck" name="action" value="posted" aria-label="${esc(p.title)} 올렸음">올림</button>`;
  return (
    `<div class="cpbr${p.date === today ? " today" : ""}${late ? " late" : ""}${done ? " done" : ""}" data-post="${esc(p.id)}">` +
    `<span class="cpbt"><time>${esc(p.date.slice(5))} ${esc(p.time)}</time>${late ? `<span class="cpl">밀림</span>` : ""}<b>${esc(p.title)}</b></span>` +
    `${form("/coupas", token, `<input type="hidden" name="id" value="${esc(p.id)}">${check}`, "cpbf")}</div>`
  );
}

const todayOf = (now: number): string => new Date(now + KST).toISOString().slice(0, 10);

/** One post's upload-table line as posted.json says now, or null when posts.json no longer has it. */
export function coupasRow(c: CoupasRead | null, id: string, token: string | null, now: number): string | null {
  const p = c?.posts.find((x) => x.id === id);
  return c && p ? row(p, c.posted[id], token, todayOf(now)) : null;
}

/** The upload table, folded under the cards' head: a line per post by date and time; past days all up fold away too. */
function uploadTable(c: CoupasRead, token: string | null, today: string): string {
  const at = (p: CoupasPost): string => `${p.date} ${p.time}`;
  const posts = [...c.posts].sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
  const allUp = (d: string): boolean => d < today && posts.every((p) => p.date !== d || c.posted[p.id]);
  const folded = posts.filter((p) => allUp(p.date));
  const open = posts.filter((p) => !allUp(p.date));
  const late = open.filter((p) => p.date < today && !c.posted[p.id]).length;
  const line = (p: CoupasPost): string => row(p, c.posted[p.id], token, today);
  return (
    `<section class="cpb" aria-label="업로드 표"><details class="cpbo"><summary><h3 class="sec"><span${late ? ` class="needs"` : ""}>업로드 표 · ${posts.length}개${late ? ` <span>밀림 ${late}</span>` : ""}</span></h3></summary>` +
    (folded.length
      ? `<details class="cpbd"><summary>지난 글 ${folded.length}개 · 다 올렸음</summary>${folded.map(line).join("")}</details>`
      : "") +
    `${open.map(line).join("")}</details></section>`
  );
}

function status(p: CoupasPost, done: Posted | undefined, token: string | null): string {
  const url = (value: string) =>
    `<input class="cpu" name="url" type="url" maxlength="500" value="${esc(value)}" placeholder="글 주소 (선택)" aria-label="글 주소">`;
  const body = done
    ? `<p class="cps">올렸음 · ${esc(kstOf(done.postedAt))}${done.url ? ` · ${linkOf(done.url)}` : ""}</p>${url(done.url)}` +
      `<div class="buttons"><button name="action" value="posted">주소 저장</button><button name="action" value="undo">되돌리기</button></div>`
    : `${url("")}<div class="buttons"><button class="primary" name="action" value="posted">올렸음</button></div>`;
  return form("/coupas", token, `<input type="hidden" name="id" value="${esc(p.id)}">${body}`);
}

const ACCOUNT = "nowon_horse";
const avatar = `<span class="thav" aria-hidden="true">n</span>`;
const src = (kind: string, id: string): string => esc(`/coupas/${kind}?id=${encodeURIComponent(id)}`);
const download = (kind: string, id: string): string => `<a class="cpbtn" href="${src(kind, id)}" download>다운로드</a>`;

/**
 * One post as Threads shows it: the account line, the body as written, its video (played in place) or picture with a
 * download beside it, the first reply as the author's own reply, then the two copy buttons and the upload check.
 */
function card(p: CoupasPost, done: Posted | undefined, token: string | null, anchor: boolean): string {
  const video = p.video
    ? `<video controls playsinline preload="metadata" src="${src("video", p.id)}"></video>${download("video", p.id)}`
    : "";
  const image = p.image ? `<img src="${src("image", p.id)}" alt="" loading="lazy">${download("image", p.id)}` : "";
  const media = video || image ? `<div class="thm">${video}${image}</div>` : "";
  const reply = p.reply
    ? `<div class="thy">${avatar}<div><span class="rt thh"><b>${ACCOUNT}</b><span class="thme">작성자</span></span>` +
      `<p class="thb">${esc(p.reply)}</p></div></div>`
    : "";
  const ai = p.video || p.aiLabel ? `<p class="note cpai">AI 정보 라벨을 켜 주세요.</p>` : "";
  return (
    `<article class="cpc"${anchor ? ` id="cp-${esc(p.id)}"` : ""} data-post="${esc(p.id)}"><span class="rt thh">${avatar}<b>${ACCOUNT}</b>` +
    `<time>${esc(p.date.slice(5))} ${esc(p.time)}</time><span class="ast ${done ? "l-working" : "l-idle"}">${done ? "올렸음" : "아직"}</span></span>` +
    `<span class="cpm">${esc(p.title)}${p.product ? ` · ${esc(p.product)}` : ""}</span>` +
    `<div class="thw${p.reply ? " on" : ""}"><p class="thb">${esc(p.body)}</p>${media}</div>${reply}` +
    `<div class="cpk">${copyCell("본문", p.body)}${p.reply ? copyCell("답글", p.reply) : ""}</div>${ai}${status(p, done, token)}</article>`
  );
}

/** One post's card as the wide pane shows it (no anchor id), or null when posts.json no longer has it. */
export function coupasCard(c: CoupasRead | null, id: string, token: string | null): string | null {
  const p = c?.posts.find((x) => x.id === id);
  return c && p ? card(p, c.posted[id], token, false) : null;
}

/** The cards grouped by day, today first, each day by time. `anchor`: the cards carry the ids a write returns to. */
export function coupasTab(c: CoupasRead | null, now: number, token: string | null, anchor = true): string {
  if (!c?.posts.length) return EMPTY;
  const today = todayOf(now);
  const days = dayOrder(
    c.posts.map((p) => p.date),
    today,
  ).map((d) => {
    const list = c.posts.filter((p) => p.date === d).sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
    const left = list.filter((p) => !c.posted[p.id]).length;
    const label =
      d === today
        ? `오늘 · ${esc(d)}`
        : d === new Date(now + KST + DAY).toISOString().slice(0, 10)
          ? `내일 · ${esc(d)}`
          : esc(d);
    return (
      `<section class="cpx" data-day="${esc(d)}"><h3 class="sec"><span class="${d === today && left ? "needs" : ""}">${label} <span>${left ? `아직 ${left}` : "다 올렸음"}</span></span></h3>` +
      list.map((p) => card(p, c.posted[p.id], token, anchor)).join("") +
      `</section>`
    );
  });
  const head = `<p class="note">${c.updatedAt ? `${esc(kstOf(c.updatedAt))} 기준 · ` : ""}복사해서 Threads 앱에 직접 올려요.</p>`;
  return (
    head +
    (c.dropped ? `<p class="note">형식이 맞지 않는 글 ${c.dropped}개는 뺐어요.</p>` : "") +
    uploadTable(c, token, today) +
    days.join("")
  );
}

/** The wide pane on a desktop: the same cards, wider. */
export const coupasPane = (c: CoupasRead | null, now: number, token: string | null): string =>
  `<div class="cpd">${coupasTab(c, now, token, false)}</div>`;
