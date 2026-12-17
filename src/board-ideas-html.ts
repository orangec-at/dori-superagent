import { COLUMNS, holdUntil, type Idea, kstDay } from "./board-ideas.ts";
import { ideaEditorSrc } from "./board-static.ts";
import { esc, form, emptyState } from "./board-thread-html.ts";

/**
 * The 아이디어 tab keeps the board's shell: the quick memo and tag chips under the tabs in the left column, the four
 * columns side by side in the wide pane. A phone, whose pane is hidden while nothing is open, shows that pane under the
 * list on this tab and swipes through the columns one at a time.
 */
export const IDEAS_STYLE = `@media (max-width:767px){body:not(.has-c) .app.ix .pane{display:flex;min-height:0}}.app.ix .pane{padding-top:12px}
.ixq{display:flex;gap:8px;margin:4px 6px 10px}.ixq input{flex:1;min-width:0;min-height:44px;padding:8px 10px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--bg);color:var(--text);font:inherit}
.ixt{display:flex;flex-wrap:wrap;gap:6px;margin:0 6px 10px}.ixt a{padding:3px 10px;border:1px solid var(--line);border-radius:var(--r-pill);font-size:var(--fs-sm);color:var(--text)}.ixt a.on{background:var(--text);color:var(--bg)}
.ixb{display:flex;gap:12px;overflow-x:auto;padding:0 48px 16px 6px;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 48px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 48px),transparent);scroll-snap-type:x mandatory}.ixc{flex:0 0 270px;scroll-snap-align:start;padding:8px;border-radius:var(--r);background:var(--bubble)}@media (max-width:599px){.ixc{flex-basis:84vw}}
.ixc h3{margin:2px 4px 8px;font-size:var(--fs-sm)}.ixc h3 span{color:var(--muted)}
.ixd{display:block;margin-bottom:8px;padding:10px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--panel);box-shadow:var(--sh-1);color:var(--text)}.ixd b{display:block}.ixw{display:inline-block;margin-top:6px;padding:1px 8px;border-radius:var(--r-pill);font-size:var(--fs-xs);background:#f1ece0;color:#7a5b12}.ixw.ok{background:#e0f0e4;color:#1d6b33}.ixd .ixg{display:block;margin-top:4px}
.ixk{margin:8px 16px;padding:12px;border:1px solid #e6d9b5;border-radius:var(--r);background:#fdf8ea;color:#222}.ixk.ok{border-color:#b9dcc2;background:#eef8f0}.ixk b{display:block}.ixk label{display:block;margin:8px 0 4px;font-size:var(--fs-sm)}.ixk input{width:100%;box-sizing:border-box;min-height:40px;padding:6px 8px;border:1px solid var(--line);border-radius:var(--r-sm);background:#fff;color:#222;font:inherit}.ixk button{width:100%;margin-top:10px;min-height:44px}.ixh2{margin:0 4px 8px;font-size:var(--fs-xs);color:var(--muted)}
.ixg{font-size:var(--fs-xs);color:var(--muted)}
.ixe{position:fixed;inset:0;z-index:50;width:min(760px,100vw);max-height:90vh;margin:auto;padding:0;border:0;border-radius:var(--r);background:var(--panel);color:var(--text);box-shadow:0 20px 60px #0005;overflow:auto}.ixe::backdrop{background:#0006}
@media (max-width:599px){.ixe{width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;border-radius:0}}
.ixh{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--line);background:var(--panel)}.ixh b{flex:1;font-size:20px}.ixs{font-size:var(--fs-xs);color:var(--muted)}
.ixx{display:inline-flex;align-items:center;min-height:40px;padding:6px 12px;border:1px solid var(--line);border-radius:var(--r-sm);color:var(--text)}
.ixed{min-height:160px;padding:8px 16px 0 48px}@media (max-width:599px){.ixed{padding-left:16px}}.ixed .cdx-quote__text,.ixed .ce-code__textarea{min-height:0;height:auto}
.ixa,.ixo{margin:8px 16px}.ixa a{word-break:break-all}.ixo summary{cursor:pointer;min-height:40px;line-height:40px}.ixo form{margin-top:8px}.ixo fieldset{display:flex;flex-direction:column;gap:6px;border:0;margin:0;padding:0}
.ixo input,.ixo select{min-height:40px;padding:6px 8px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--bg);color:var(--text);font:inherit}.ixm{display:flex;gap:6px}.ixm select{flex:1}`;

const KST = 9 * 3_600_000;
const day = (iso: string): string => new Date(Date.parse(iso) + KST).toISOString().slice(5, 10).replace("-", "/");
const tagLine = (c: Idea): string => c.tags.map((t) => `#${esc(t)}`).join(" ");
const DAY = 86_400_000;
/** Days left in 보류함 on `now`'s KST day; 0 or less means it may come out. */
const daysLeft = (c: Idea, now: number): number =>
  Math.round((Date.parse(holdUntil(c.at)) - Date.parse(kstDay(now))) / DAY);
const short = (d: string): string => d.slice(5).replace("-", "/");

/** Under the title: how long a 보류함 card still rests, or the 끝 기준 and 날짜 a taken-out card was given. */
function mark(c: Idea, now: number): string {
  if (c.col === "seed") {
    const n = daysLeft(c, now);
    return n > 0
      ? `<span class="ixw">D-${n} · ${short(holdUntil(c.at))}부터</span>`
      : '<span class="ixw ok">꺼낼 수 있음</span>';
  }
  if (!c.goal && !c.due) return "";
  return `<span class="ixg">끝: ${esc(c.goal ?? "")}${c.goal && c.due ? " · " : ""}${c.due ? short(c.due) : ""}</span>`;
}

const hrefOf = (t: string | null, d: string | null = null): string =>
  `/?tab=ideas${t ? `&p=${encodeURIComponent(t)}` : ""}${d ? `&d=${d}` : ""}`;

/** A card on the board: its title and its mark; the body opens in the modal. */
const card = (c: Idea, t: string | null, now: number): string =>
  `<a class="ixd" id="i-${esc(c.id)}" href="${esc(hrefOf(t, c.id))}"><b>${esc(c.title)}</b>${mark(c, now)}</a>`;

/** A 보류함 card's way out to 다듬는 중: one line each for 끝 기준 and 날짜, a warning (never a refusal) before HOLD_DAYS. */
function release(c: Idea, token: string | null, now: number): string {
  const n = daysLeft(c, now);
  const head =
    n > 0
      ? `<b>아직 묵히는 중 · D-${n}</b><span class="ixg">${short(holdUntil(c.at))}에 꺼낼 수 있어요. 지금 꺼내도 막지는 않아요.</span>`
      : '<b>꺼낼 수 있음</b><span class="ixg">먼저 지금 하던 하나를 끝내거나 접었나요?</span>';
  return `<div class="ixk${n > 0 ? "" : " ok"}">${form(
    "/ideas",
    token,
    `<input type="hidden" name="id" value="${esc(c.id)}"><input type="hidden" name="action" value="move"><input type="hidden" name="col" value="draft">${head}` +
      `<label>끝 기준 (한 줄)<input name="goal" maxlength="120" placeholder="무엇이 되면 끝인가"></label>` +
      `<label>날짜<input name="due" type="date" value="${kstDay(now + 7 * DAY)}"></label>` +
      `<button class="primary">${n > 0 ? "그래도 꺼내기" : "꺼내기"} → 다듬는 중</button>`,
  )}</div>`;
}

/**
 * The opened card as a modal: the block editor (idea-editor.js, saving its blocks as the viewer types), the old 짭노션
 * link read-only when one was pasted, and the forms that rename, retag, move or hand it over. Without a token the
 * editor opens read-only; without script the dialog still shows, open in place.
 */
function modal(c: Idea, t: string | null, token: string | null, now: number): string {
  const hidden = `<input type="hidden" name="id" value="${esc(c.id)}">`;
  const move = form(
    "/ideas",
    token,
    `${hidden}<input type="hidden" name="action" value="move"><div class="ixm"><select name="col" aria-label="옮길 열">${COLUMNS.map(([k, n]) => `<option value="${k}"${k === c.col ? " selected" : ""}>${n}</option>`).join("")}</select><button>옮기기</button></div>`,
  );
  const edit = form(
    "/ideas",
    token,
    `${hidden}<input type="hidden" name="action" value="edit"><input type="hidden" name="v" value="${esc(c.savedAt)}">` +
      `<input name="title" maxlength="120" required value="${esc(c.title)}" aria-label="제목">` +
      `<input name="tags" value="${esc(c.tags.join(" "))}" placeholder="태그 (띄어쓰기로 구분)" aria-label="태그"><button>저장</button>`,
  );
  const todoc =
    c.col === "ready"
      ? form(
          "/ideas",
          token,
          `${hidden}<input type="hidden" name="action" value="todoc"><button class="primary">${c.doc ? "문서 다시 넘기기" : "보드 문서로 넘기기"}</button>`,
        )
      : "";
  const doc = c.doc ? `<a class="ixg" href="/?tab=docs&amp;d=${esc(c.doc)}">문서로 보기 →</a>` : "";
  const affine = c.affine
    ? `<p class="ixg ixa">예전 짭노션 링크: <a href="${esc(c.affine)}" target="_blank" rel="noopener noreferrer">${esc(c.affine)}</a></p>`
    : "";
  const body = c.body ?? { rev: 0, blocks: [] };
  const blocks = JSON.stringify(body.blocks).replace(/</g, "\\u003c");
  const src = ideaEditorSrc();
  return (
    `<dialog class="ixe" open aria-labelledby="ixe-t"><div class="ixh"><b id="ixe-t">${esc(c.title)}</b><span class="ixs" role="status"></span>` +
    `<a class="ixx" href="${esc(hrefOf(t))}">닫기</a></div>` +
    `<div id="ixe" class="ixed" data-id="${esc(c.id)}" data-csrf="${esc(token ?? "")}" data-rev="${body.rev}"></div>` +
    `<script type="application/json" id="ixe-blocks">${blocks}</script>${affine}${c.col === "seed" ? release(c, token, now) : ""}` +
    `<details class="ixo"><summary>제목 · 태그 · 옮기기</summary><span class="ixg">${tagLine(c)}${c.tags.length ? " · " : ""}적은 날 ${day(c.at)} · 고친 날 ${day(c.savedAt)}</span> ${doc}${edit}${move}${todoc}</details></dialog>` +
    (src ? `<script type="module" src="${src}"></script>` : "")
  );
}

/** The left column under the tabs: the quick memo and the tag chips (`t`, the view's `p`, is the one filtering). */
export function ideasTab(cards: Idea[], t: string | null, token: string | null): string {
  const quick = form(
    "/ideas",
    token,
    `<input type="hidden" name="action" value="add"><div class="ixq"><input name="text" maxlength="300" required placeholder="떠오른 생각 한 줄 (#태그 가능)" aria-label="빠른 메모"><button class="primary">추가</button></div>`,
  );
  const tags = [...new Set(cards.flatMap((c) => c.tags))].sort();
  const chips = tags.length
    ? `<nav class="ixt" aria-label="태그"><a${t ? "" : ' class="on"'} href="${hrefOf(null)}">전체</a>${tags.map((x) => `<a${x === t ? ' class="on"' : ""} href="${esc(hrefOf(x))}">#${esc(x)}</a>`).join("")}</nav>`
    : "";
  const empty = cards.length ? "" : emptyState("💡", "아직 아이디어가 없어요.", "위 칸에 한 줄 적고 [추가]를 눌러요.");
  return `${quick}${chips}${empty}`;
}

/** The pane: the four columns, the cards `t` filters; `i` (the view's `d`) is the card open in the modal. */
export function ideasPane(
  cards: Idea[],
  t: string | null,
  i: string | null,
  token: string | null,
  now: number,
): string {
  const shown = t ? cards.filter((c) => c.tags.includes(t)) : cards;
  const cols = COLUMNS.map(([k, n]) => {
    const list = shown.filter((c) => c.col === k);
    const hint = k === "seed" ? '<p class="ixh2">적고 7일 묵혀요. 하나를 끝내거나 접은 뒤 꺼내요.</p>' : "";
    return `<section class="ixc"><h3>${n} <span>${list.length}</span></h3>${hint}${list.map((c) => card(c, t, now)).join("")}</section>`;
  }).join("");
  const open = cards.find((c) => c.id === i);
  return `<div class="ixb">${cols}</div>${open ? modal(open, t, token, now) : ""}`;
}
