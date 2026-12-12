import { AFFINE, COLUMNS, type Idea } from "./board-ideas.ts";
import { esc, form } from "./board-thread-html.ts";

/**
 * The 아이디어 tab keeps the board's shell: the quick memo and tag chips under the tabs in the left column, the four
 * columns side by side in the wide pane. A phone, whose pane is hidden while nothing is open, shows that pane under the
 * list on this tab and swipes through the columns one at a time.
 */
export const IDEAS_STYLE = `@media (max-width:767px){body:not(.has-c) .app.ix .pane{display:flex;min-height:0}}.app.ix .pane{padding-top:12px}
.ixq{display:flex;gap:8px;margin:4px 6px 10px}.ixq input{flex:1;min-width:0;min-height:44px;padding:8px 10px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--bg);color:var(--text);font:inherit}
.ixt{display:flex;flex-wrap:wrap;gap:6px;margin:0 6px 10px}.ixt a{padding:3px 10px;border:1px solid var(--line);border-radius:var(--r-pill);font-size:var(--fs-sm);color:var(--text)}.ixt a.on{background:var(--text);color:var(--bg)}
.ixb{display:flex;gap:12px;overflow-x:auto;padding:0 6px 16px;scroll-snap-type:x mandatory}.ixc{flex:0 0 270px;scroll-snap-align:start;padding:8px;border-radius:var(--r);background:var(--bubble)}@media (max-width:599px){.ixc{flex-basis:84vw}}
.ixc h3{margin:2px 4px 8px;font-size:var(--fs-sm)}.ixc h3 span{color:var(--muted)}
.ixd{margin-bottom:8px;padding:9px 10px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--panel);box-shadow:var(--sh-1)}.ixd summary{cursor:pointer;list-style:none}.ixd summary b{display:block}
.ixg{font-size:var(--fs-xs);color:var(--muted)}.ixd p{white-space:pre-wrap;margin:8px 0}.ixd form{margin-top:8px}.ixd fieldset{display:flex;flex-direction:column;gap:6px;border:0;margin:0;padding:0}
.ixd input,.ixd textarea,.ixd select{min-height:40px;padding:6px 8px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--bg);color:var(--text);font:inherit}.ixm{display:flex;gap:6px}.ixm select{flex:1}.ixm input{flex:1;min-width:0}
.ixa{display:inline-flex;align-items:center;min-height:40px;margin-top:8px;padding:6px 12px;border:1px solid var(--line);border-radius:var(--r-sm);font-weight:600}`;

const KST = 9 * 3_600_000;
const day = (iso: string): string => new Date(Date.parse(iso) + KST).toISOString().slice(5, 10).replace("-", "/");
const tagLine = (c: Idea): string => c.tags.map((t) => `#${esc(t)}`).join(" ");

const hrefOf = (t: string | null): string => `/?tab=ideas${t ? `&p=${encodeURIComponent(t)}` : ""}`;

/** A card: its title, tags and date; opened, its note and the forms that move, edit or hand it over. */
function card(c: Idea, open: boolean, token: string | null): string {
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
      `<textarea name="note" rows="4" maxlength="800" placeholder="메모" aria-label="메모">${esc(c.note)}</textarea>` +
      `<input name="tags" value="${esc(c.tags.join(" "))}" placeholder="태그 (띄어쓰기로 구분)" aria-label="태그"><button>저장</button>`,
  );
  const affine =
    (c.affine
      ? `<a class="ixa" href="${esc(c.affine)}" target="_blank" rel="noopener noreferrer">↗ 짭노션에서 열기</a>`
      : `<p class="ixg">긴 글은 짭노션에서 페이지를 만들고 그 주소를 여기 붙여 주세요.</p>`) +
    form(
      "/ideas",
      token,
      `${hidden}<input type="hidden" name="action" value="affine"><input type="hidden" name="v" value="${esc(c.savedAt)}">` +
        `<div class="ixm"><input name="url" type="url" maxlength="300" value="${esc(c.affine ?? "")}" placeholder="${AFFINE}…" aria-label="짭노션 주소"><button>주소 저장</button></div>`,
    );
  const doc = c.doc ? `<a class="ixg" href="/?tab=docs&amp;d=${esc(c.doc)}">문서로 보기 →</a>` : "";
  const todoc =
    c.col === "ready"
      ? form(
          "/ideas",
          token,
          `${hidden}<input type="hidden" name="action" value="todoc"><button class="primary">${c.doc ? "문서 다시 넘기기" : "보드 문서로 넘기기"}</button>`,
        )
      : "";
  return (
    `<details class="ixd" id="i-${esc(c.id)}"${open ? " open" : ""}><summary><b>${esc(c.title)}</b>` +
    `<span class="ixg">${tagLine(c)}${c.tags.length ? " · " : ""}${day(c.at)}${c.doc ? " · 문서" : ""}${c.affine ? " · 짭노션" : ""}</span></summary>` +
    `${c.note ? `<p>${esc(c.note)}</p>` : ""}<span class="ixg">적은 날 ${day(c.at)} · 고친 날 ${day(c.savedAt)}</span> ${doc}${affine}${move}${edit}${todoc}</details>`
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
  const empty = cards.length ? "" : `<p class="note">아직 아이디어가 없어요. 한 줄 적고 [추가]를 눌러요.</p>`;
  return `${quick}${chips}${empty}`;
}

/** The pane: the four columns, the cards `t` filters; `i` (the view's `d`) is the card a write came back to, open. */
export function ideasPane(cards: Idea[], t: string | null, i: string | null, token: string | null): string {
  const shown = t ? cards.filter((c) => c.tags.includes(t)) : cards;
  const cols = COLUMNS.map(([k, n]) => {
    const list = shown.filter((c) => c.col === k);
    return `<section class="ixc"><h3>${n} <span>${list.length}</span></h3>${list.map((c) => card(c, c.id === i, token)).join("")}</section>`;
  }).join("");
  return `<div class="ixb">${cols}</div>`;
}
