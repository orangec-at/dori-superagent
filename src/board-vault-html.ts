import { esc, emptyState } from "./board-thread-html.ts";
import type { VaultView } from "./board-vault.ts";
import { graphSvg } from "./board-vault-svg.ts";
import type { VaultCommit } from "./vault-git.ts";
import type { VaultIndex } from "./vault-index.ts";
import { noPreview } from "./vault-index.ts";

/**
 * The 옵시디언 tab. A phone gets everything in the list, top to bottom: the numbers, the search, the graph, the open
 * note, the open folder's notes, the recent changes. A desktop gets the graph and the open note in the wide pane.
 */
export const VAULT_STYLE = `.vst{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:0 4px 10px}
.vst div{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-sm);box-shadow:var(--sh-1);padding:6px 8px;min-width:0}.vst b{display:block;font-size:var(--fs-lg);font-variant-numeric:tabular-nums}.vst span{color:var(--muted);font-size:var(--fs-xs)}
.vq{display:flex;gap:6px;margin:0 4px 10px}.vq input[type=search]{flex:1;min-width:0;min-height:44px;padding:8px 12px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--bg);color:var(--text);font:inherit}
.vg{margin:0 0 10px}.vsv{display:block;width:100%;height:auto;max-height:82vh;background:var(--panel);border-radius:var(--r);touch-action:manipulation}
.vsv .ve{stroke:var(--muted);stroke-opacity:.32}.vsv .vt{stroke:var(--muted);stroke-opacity:.25;stroke-dasharray:4 6}.vsv .vh{fill:transparent}
.vsv .vn{stroke:var(--bg);stroke-width:2}.vsv .vn.r2{opacity:.6}.vsv .vn.r0,.vsv .vn.on{stroke:var(--text);stroke-width:4}.vsv a:hover .vn{stroke:var(--text)}
.vsv .vl{fill:var(--text);font-size:21px;text-anchor:middle;paint-order:stroke;stroke:var(--panel);stroke-width:5px;stroke-linejoin:round;pointer-events:none}.vsv .vl.b{font-size:27px;font-weight:600}
.vcap{color:var(--muted);font-size:var(--fs-xs);margin:6px 6px 0}.vp{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--sh-1);padding:12px 14px;margin:0 0 12px;min-width:0;overflow-wrap:anywhere}
.vp h3{margin:0 0 4px;font-size:var(--fs-lg)}.vpath{margin:0 0 2px;color:var(--muted);font:12.5px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace}.vp details{margin:8px 0 0}.vp summary{cursor:pointer;font-weight:600;font-size:var(--fs-sm);min-height:32px}
.vp ul{margin:4px 0 0;padding-left:18px;font-size:var(--fs-sm)}.vp li{margin:3px 0}.vpre{margin:10px 0 0;padding:10px 12px;background:var(--bg);border-radius:var(--r-sm);white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;max-height:60vh;overflow:auto}
.vrc{margin:0 4px 8px;padding:8px 10px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--panel);box-shadow:var(--sh-1)}.vrc p{margin:0 0 4px;font-size:var(--fs-sm);color:var(--muted)}.vrc p b{color:var(--text);font-weight:600}.vrc ul{margin:0;padding-left:18px;font-size:var(--fs-sm)}.vrc li{margin:2px 0;overflow-wrap:anywhere}
.vd{display:grid;gap:12px;padding:14px;align-items:start}@media (min-width:1200px){.vd.two{grid-template-columns:minmax(0,1fr) 340px}.vd .vp{position:sticky;top:14px;max-height:calc(100dvh - 28px);overflow:auto}}
@media (min-width:768px){.list .vx{display:none}}`;

const KST = 9 * 3_600_000;
const LINKS_SHOWN = 50;
const RECENT_SHOWN = 8;
const kst = (ms: number): string => new Date(ms + KST).toISOString().slice(0, 16).replace("T", " ");
const href = (o: { q?: string; n?: string; f?: string }): string => {
  const p = new URLSearchParams({ tab: "vault" });
  if (o.q) p.set("q", o.q);
  if (o.n !== undefined) p.set("n", o.n);
  if (o.f !== undefined) p.set("f", o.f);
  return `/?${p}`;
};
const noteLink = (ix: VaultIndex, i: number, q: string): string =>
  `<a href="${esc(href({ q, n: ix.notes[i]!.path }))}">${esc(ix.notes[i]!.title)}</a>`;
const row = (ix: VaultIndex, i: number, q: string, on: boolean): string => {
  const n = ix.notes[i]!;
  return (
    `<a class="row${on ? " on" : ""}" href="${esc(href({ q, n: n.path }))}"><span class="rb"><span class="rt"><b>${esc(n.title)}</b>` +
    `<span class="ago">링크 ${n.out.length + n.in.length}</span></span><span class="rs">${esc(n.path)}</span></span></a>`
  );
};

function graph(v: Extract<VaultView, { kind: "ready" }>): string {
  const folders = v.note === null;
  const open = folders ? v.folder : v.ix.notes[v.note!]!.path;
  const svg = graphSvg(v.graph, folders, open, (key) => (folders ? href({ f: key }) : href({ q: v.q, n: key })));
  const cap = folders
    ? "폴더 지도 · 점 크기 = 노트 수 · 선 굵기 = 폴더끼리 링크 수 · 점을 누르면 그 폴더의 노트"
    : `가운데 노트에서 1~2단계 · 점 ${v.graph.nodes.length}개 · 점을 누르면 그 노트로 · <a href="${esc(href({}))}">폴더 지도</a>`;
  return `<div class="vg">${svg}<p class="vcap">${cap}</p></div>`;
}

function links(title: string, ix: VaultIndex, list: number[], q: string): string {
  const shown = list
    .slice(0, LINKS_SHOWN)
    .map((i) => `<li>${noteLink(ix, i, q)}</li>`)
    .join("");
  const more = list.length > LINKS_SHOWN ? `<li class="meta">외 ${list.length - LINKS_SHOWN}개</li>` : "";
  return `<details${list.length ? " open" : ""}><summary>${title} ${list.length}</summary>${list.length ? `<ul>${shown}${more}</ul>` : ""}</details>`;
}

function panel(v: Extract<VaultView, { kind: "ready" }>): string {
  if (v.note === null) return "";
  const n = v.ix.notes[v.note]!;
  const c = n.commit;
  const when = c ? `${kst(n.at)} KST · ${esc(c.subject)} (${esc(c.author)})` : `${kst(n.at)} KST · 파일 수정 시각`;
  const text = noPreview(n.path)
    ? `<p class="note">이 폴더(resources/raw)는 본문 미리보기를 보여 주지 않아요.</p>`
    : n.preview
      ? `<pre class="vpre">${esc(n.preview)}</pre>`
      : `<p class="note">본문이 비어 있어요.</p>`;
  return (
    `<section class="vp" aria-label="노트"><h3>${esc(n.title)}</h3><p class="vpath">${esc(n.path)}</p><p class="meta">${when}</p>` +
    `${links("나가는 링크", v.ix, n.out, v.q)}${links("들어오는 링크", v.ix, n.in, v.q)}${text}</section>`
  );
}

function recent(ix: VaultIndex, list: VaultCommit[], q: string): string {
  if (!list.length) return "";
  const one = (c: VaultCommit): string => {
    const notes = c.paths
      .slice(0, RECENT_SHOWN)
      .map(
        (p) =>
          `<li>${noteLink(ix, ix.byPath.get(p)!, q)} <span class="meta">${esc(p.split("/").slice(0, -1).join("/"))}</span></li>`,
      )
      .join("");
    const more = c.paths.length > RECENT_SHOWN ? `<li class="meta">외 ${c.paths.length - RECENT_SHOWN}개</li>` : "";
    return `<div class="vrc"><p>${kst(c.at)} · <b>${esc(c.subject)}</b> · ${esc(c.author)}</p><ul>${notes}${more}</ul></div>`;
  };
  return `<h3 class="sec"><span>최근 바뀐 노트</span></h3>${list.map(one).join("")}`;
}

/** The list pane's body: the numbers, the search and its results, then (a phone) the graph and note, the folder, the recent changes. */
const LOCKED = "재일 님 tailnet 계정(또는 Cloudflare Access 허용 메일)으로 열어야 vault 를 볼 수 있어요.";

export function vaultTab(v: VaultView): string {
  if (v.kind === "off") return emptyState("🗂", "이 보드에는 옵시디언 vault 가 연결되어 있지 않아요.");
  if (v.kind === "locked") return emptyState("🔒", LOCKED, "허용된 기기에서 보드를 열어요.");
  if (v.kind === "wait")
    return `<p class="note">${v.error ? `vault 를 읽지 못했어요: ${esc(v.error)}` : "vault 색인을 만드는 중이에요. 잠시 뒤 새로 고쳐 주세요."}</p>`;
  const s = v.stats;
  const stat = (n: number, label: string): string =>
    `<div><b>${n.toLocaleString("en-US")}</b><span>${label}</span></div>`;
  const stats = `<div class="vst">${stat(s.notes, "노트")}${stat(s.links, "링크")}${stat(s.isolated, "고립 노트")}${stat(s.recent, "최근 7일")}</div>`;
  const search =
    `<form class="vq" method="get" action="/" role="search"><input type="hidden" name="tab" value="vault">` +
    `<input type="search" name="q" value="${esc(v.q)}" maxlength="200" placeholder="노트 제목으로 찾기" aria-label="노트 제목으로 찾기"><button>찾기</button></form>`;
  const open = v.note === null ? null : v.note;
  const results = v.q
    ? `<h3 class="sec"><span>찾은 노트 <span>${v.results.length}${v.results.length === 30 ? "+" : ""}</span></span></h3>` +
      (v.results.map((i) => row(v.ix, i, v.q, i === open)).join("") ||
        `<p class="note">제목에 "${esc(v.q)}" 가 든 노트가 없어요.</p>`)
    : "";
  const missing = v.missing ? `<p class="note">찾을 수 없는 노트예요. 폴더 지도를 보여 드려요.</p>` : "";
  const folder = v.folderList
    ? `<h3 class="sec"><span>${esc(v.folder || "(최상위)")} <span>${v.folderList.total}</span></span></h3>` +
      v.folderList.list.map((i) => row(v.ix, i, "", false)).join("") +
      (v.folderList.total > v.folderList.list.length
        ? `<p class="note">링크가 많은 ${v.folderList.list.length}개만 보여요.</p>`
        : "")
    : "";
  // On a phone the open note comes before the search results it was picked from; with none open, the results first.
  const phone = `<div class="vx">${graph(v)}${panel(v)}</div>`;
  const body = open === null ? `${results}${phone}` : `${phone}${results}`;
  return `${stats}${search}${missing}${body}${folder}${recent(v.ix, v.ix.recent, v.q)}`;
}

/** The wide pane on a desktop: the graph, and the open note beside it. */
export function vaultPane(v: VaultView): string {
  return v.kind === "ready"
    ? `<div class="vd${v.note === null ? "" : " two"}">${graph(v)}${panel(v)}</div>`
    : `<p class="note">${v.kind === "locked" ? LOCKED : "vault 를 아직 볼 수 없어요."}</p>`;
}
