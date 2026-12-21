import { mermaidSrc } from "./board-static.ts";
import { esc } from "./board-thread-html.ts";
import { DOC_SANDBOX } from "./doc-frame.ts";
import type { Doc, DocMeta, DocsView } from "./docs.ts";
import { inline, renderMd } from "./docs-md.ts";

/**
 * The open document reads like an artifact, on a phone first: a card on top (title, one-line summary, date and project),
 * 17px text at line height 1.75 in a 42rem measure, Korean kept whole per word, a long link broken anywhere. A wide table
 * scrolls in its own box under a header row that stays; callouts are tinted by kind; a picture shrinks to the column
 * and opens full size on a tap; light and dark follow the system, and print drops the board around the article. A
 * mermaid diagram fits the column whole; a wide one opens at its own size on a tap and scrolls sideways in its box.
 * On a wide screen the board's nav column (☰ 메뉴) and the list (« 목록) fold away each on its own and the document takes
 * their width (doc-fold.js remembers each), a markdown measure widens to 54rem and an HTML artifact takes the whole pane.
 */
export const DOCS_STYLE = `.dc .rt b{white-space:normal;word-break:keep-all;overflow-wrap:anywhere}.dc .rs{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:keep-all;overflow-wrap:anywhere}.dc .ago{flex:none}
@media (min-width:1280px){.app.dc{--lw:clamp(320px,26vw,480px)}}
.doc{width:100%}.doc .back{font-size:16px}
.md{width:100%;max-width:calc(42rem + 40px);margin:0 auto;padding:22px 20px 80px;font-size:17px;line-height:1.75;word-break:keep-all;overflow-wrap:break-word}
.dhead{margin:0 0 26px;padding:0 0 20px;border-bottom:1px solid var(--line)}.dhead h1{margin:0 0 10px;font-size:1.6em;line-height:1.3;letter-spacing:-.02em;overflow-wrap:break-word}
.dsum{margin:0 0 14px;color:var(--muted);font-size:1.02em;line-height:1.6}.dmeta{display:flex;flex-wrap:wrap;gap:6px;margin:0;font-size:13px;line-height:1.4;color:var(--muted)}
.dmeta span{padding:3px 10px;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--panel)}
.md h2,.md h3,.md h4,.md h5,.md h6{line-height:1.35;letter-spacing:-.01em;scroll-margin-top:72px}.md h1{font-size:1.4em;margin:1.8em 0 .6em}.md h2{font-size:1.3em;margin:2.2em 0 .7em}
.md h3{font-size:1.1em;margin:1.8em 0 .5em}.md h4,.md h5,.md h6{font-size:1em;margin:1.5em 0 .4em}.md>:first-child,.dhead+*,.toc+*{margin-top:0}
.md p,.md ul,.md ol,.md blockquote,.md pre,.md .tbl{margin:0 0 1.15em}.md ul,.md ol{padding-left:1.35em}.md li{margin:.35em 0}.md li>ul,.md li>ol{margin:.35em 0}.md li::marker{color:var(--muted)}
.md blockquote{margin-left:0;padding:.1em 0 .1em 1em;border-left:3px solid var(--line);color:var(--muted)}.md hr{border:0;border-top:1px solid var(--line);margin:2.4em 0}
.md a{color:var(--link);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px;overflow-wrap:anywhere}
.md .fig{display:block;margin:0 0 1.15em;text-decoration:none}.md li .fig,.md td .fig{margin:.3em 0}.md img{display:block;max-width:100%;height:auto;border:1px solid var(--line);border-radius:var(--r)}
.md a:focus-visible,.toc summary:focus-visible{outline:2px solid var(--link);outline-offset:2px;border-radius:var(--r-xs)}
.md code{font:.86em/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;background:color-mix(in srgb,var(--text) 8%,transparent);padding:.12em .38em;border-radius:var(--r-xs);overflow-wrap:anywhere}
.md pre{overflow-x:auto;padding:14px 16px;background:var(--panel);border:1px solid var(--line);border-radius:var(--r);word-break:normal}.md pre code{padding:0;background:none;font-size:13.5px;line-height:1.6;white-space:pre;overflow-wrap:normal}
.md pre.mermaid{font:13.5px/1.6 var(--mono);white-space:pre;overscroll-behavior-x:contain}.md pre.mermaid.drawn{white-space:normal;line-height:1.4}.md pre.mermaid svg{display:block;margin:0 auto;height:auto}
.md pre.mermaid.zoom{cursor:zoom-in}.md pre.mermaid.full{cursor:zoom-out}.md pre.mermaid.full svg{width:var(--w);max-width:none!important}
.md .mmd-err{margin:-.8em 0 1.15em;font-size:13px;color:var(--muted)}
.md .tbl{overflow:auto;max-height:min(75vh,640px);border:1px solid var(--line);border-radius:var(--r);overscroll-behavior-x:contain}
.md table{border-collapse:separate;border-spacing:0;min-width:100%;font-size:14.5px;line-height:1.5;font-variant-numeric:tabular-nums}
.md th,.md td{padding:8px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;min-width:7em}.md th+th,.md td+td{border-left:1px solid var(--line)}
.md th{position:sticky;top:0;z-index:1;background:var(--panel);font-weight:600;white-space:nowrap}.md tbody tr:nth-child(even) td{background:color-mix(in srgb,var(--panel) 55%,transparent)}.md tbody tr:last-child td{border-bottom:0}
.callout{--c:var(--muted);margin:0 0 1.2em;padding:12px 16px;border:1px solid color-mix(in srgb,var(--c) 32%,transparent);border-left:4px solid var(--c);border-radius:var(--r);background:color-mix(in srgb,var(--c) 9%,var(--bg))}
.callout .ct{margin:0 0 6px;font-size:15px;font-weight:600}.callout .ct b{color:var(--c);margin-right:4px}.callout>:last-child{margin-bottom:0}.callout ul,.callout ol{margin-bottom:.6em}
.c-decide{--c:var(--needs)}.c-sum{--c:var(--blue)}.c-warn{--c:var(--red)}.c-note{--c:var(--idle)}
.toc{margin:0 0 26px;padding:10px 16px;border:1px solid var(--line);border-radius:var(--r);font-size:15px;line-height:1.5}.toc summary{cursor:pointer;font-weight:600;color:var(--muted)}
.hframe{display:block;width:100%;height:70vh;margin:0;border:0;background:transparent}.md iframe.oui{display:block;width:100%;height:240px;margin:0 0 1.15em;border:0;background:transparent}.md.hd{max-width:none}
.dfold,.mfold{display:none;flex:none;padding:2px 10px;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--panel);color:var(--muted);font:inherit;font-size:15px;cursor:pointer}
.dfold[aria-pressed=true],.mfold[aria-pressed=true]{color:var(--text)}
@media (min-width:768px) and (max-width:1023px){.dfold{display:inline-block}.app.dc.listfold{grid-template-columns:minmax(0,1fr)}.app.dc.listfold>.list{display:none}}
@media (min-width:1024px){.dfold,.mfold{display:inline-block}.app.mk.pj.dc{grid-template-columns:var(--nw,248px) var(--lw,340px) minmax(0,1fr)}
.app.mk.dc.navfold{--nw:0px}.app.mk.dc.navfold .lnav{display:none}.app.mk.dc.listfold{--lw:0px}.app.mk.dc.listfold .lbody{display:none}}
@media (min-width:1024px){.md{max-width:calc(54rem + 40px)}.md.hd{max-width:none;padding-left:28px;padding-right:28px}}
.toc ol{margin:8px 0 4px;padding-left:1.4em}.toc li{margin:.4em 0}.toc a{color:var(--text);text-decoration:none}
@media print{:root{--bg:#fff;--panel:#f4f5f4;--text:#111;--muted:#555;--line:#d6dad9;--link:#111}.list,.rec-h,.toc,#news,.dfold,.mfold{display:none!important}.app{display:block!important}
.pane{min-height:0}.md{max-width:none;padding:0;font-size:11pt;line-height:1.6}.md .tbl{overflow:visible;max-height:none}.md th{position:static}
.callout,.md pre,.md tr,.md .fig{break-inside:avoid}.md h2,.md h3{break-after:avoid}}`;

/** A body opening with `# 제목` gives the card its title; that line is not drawn twice. */
const LEAD_H1 = /^\s*#[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*(?:\n|$)/;

const KST = 9 * 3_600_000;
const kstOf = (iso: string, n: number): string => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : new Date(t + KST).toISOString().slice(0, n).replace("T", " ");
};
const hrefOf = (p: string | null, d: string | null = null): string => {
  const q = new URLSearchParams({ tab: "docs" });
  if (p) q.set("p", p);
  if (d) q.set("d", d);
  return `/?${q}`;
};

/** The list: a chip per project (`&p=` keeps one), then the documents newest first with their one-line summary. */
export function docsTab(v: DocsView | null): string {
  const p = v?.p ?? null;
  const all = v?.projects ?? [];
  const chip = (label: string, to: string | null): string =>
    `<a class="chip${to === p ? " on" : ""}" href="${esc(hrefOf(to))}">${esc(label)}</a>`;
  const chips = all.length
    ? `<nav class="chips">${chip("전체", null)}${all.map((x) => chip(x, x)).join("")}</nav>`
    : "";
  const rows = (v?.list ?? [])
    .map(
      (m) =>
        `<a class="row${m.id === v?.open?.id ? " on" : ""}" href="${esc(hrefOf(p, m.id))}"><span class="rb"><span class="rt"><b>${esc(m.title)}</b>` +
        `<span class="ago">${esc(kstOf(m.date, 10))}</span></span><span class="rs">${m.project ? `<span class="proj">${esc(m.project)}</span>${m.summary ? " · " : ""}` : ""}${esc(m.summary ?? "")}</span></span></a>`,
    )
    .join("");
  const empty = p ? "이 프로젝트의 문서가 없어요." : "아직 문서가 없어요.";
  return chips + (rows || `<p class="note">${empty}</p>`);
}

/** The open document: a sticky header (← 목록, title), the summary card, the h2 table of contents folded, the body. */
export function docPane(v: DocsView | null): string {
  const back = `<a class="back" href="${esc(hrefOf(v?.p ?? null))}" aria-label="목록으로">← 목록</a>`;
  if (v?.missing)
    return `<div class="doc"><header class="rec-h">${back}</header><p class="note">찾을 수 없는 문서예요.</p></div>`;
  if (!v?.open) return `<p class="note">문서를 고르면 여기서 읽어요.</p>`;
  const d = v.open;
  // Loaded in place, not deferred: a folded column is folded before the page first paints.
  const fold =
    `<script src="/doc-fold.js"></script><button class="mfold" type="button" aria-label="보드 메뉴 접기" aria-pressed="false">☰ 메뉴</button>` +
    `<button class="dfold" type="button" aria-label="목록 접기" aria-pressed="false">« 목록</button>`;
  const head = `<div class="doc"><header class="rec-h">${fold}${back}<div class="title"><b>${esc(d.title)}</b></div></header>`;
  const { html, scripts } = docArticle(d);
  return `${head}${html}${scripts.map((s) => `<script src="${esc(s)}" defer></script>`).join("")}</div>`;
}

/**
 * A document's article (card, table of contents, body) and the scripts it needs, in load order: the board's 문서 tab
 * and the /app shell (board-app.ts) draw the same HTML.
 */
export function docArticle(d: Doc): { html: string; scripts: string[] } {
  // An HTML artifact runs in a sandboxed frame of its own (doc-frame.ts): scripts and new tabs, never the board's origin.
  if (d.kind === "html")
    return {
      html:
        `<article class="md hd">${card(d, esc(d.title))}<iframe class="hframe" sandbox="${DOC_SANDBOX}" ` +
        `src="/docs/frame/${esc(d.id)}/" title="${esc(d.title)}" referrerpolicy="no-referrer"></iframe></article>`,
      scripts: ["/doc-frame.js"],
    };
  const h1 = LEAD_H1.exec(d.body);
  const { html, toc } = renderMd(h1 ? d.body.slice(h1[0].length) : d.body, d.id);
  // The mermaid bundle is megabytes: only a document with a diagram loads it, and doc-mermaid.js runs after it.
  const mermaid = html.includes('<pre class="mermaid">') ? mermaidSrc() : null;
  // An ```openui block is a frame that loads the OpenUI bundle itself (doc-frame.ts); the page only sizes it.
  const scripts = [
    ...(mermaid ? [mermaid, "/doc-mermaid.js"] : []),
    ...(html.includes('<iframe class="oui"') ? ["/doc-frame.js"] : []),
  ];
  const contents = toc.length
    ? `<details class="toc"><summary>목차 ${toc.length}</summary><ol>${toc.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join("")}</ol></details>`
    : "";
  return {
    html: `<article class="md">${card(d, h1 ? inline(h1[1]!) : esc(d.title))}${contents}${html}</article>`,
    scripts,
  };
}

/** The summary card: the title (already HTML), the one-line summary, the date and project. */
function card(d: DocMeta, title: string): string {
  const facts = [d.date ? `${kstOf(d.date, 16)} KST` : "", d.project ?? ""].filter(Boolean);
  return (
    `<header class="dhead"><h1>${title}</h1>` +
    `${d.summary ? `<p class="dsum">${esc(d.summary)}</p>` : ""}` +
    `${facts.length ? `<p class="dmeta">${facts.map((f) => `<span>${esc(f)}</span>`).join("")}</p>` : ""}</header>`
  );
}
