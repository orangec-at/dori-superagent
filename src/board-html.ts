import { AGENTS_STYLE } from "./board-agents-html.ts";
import { channelPane, channelsList, openChannel, type Sources } from "./board-channels-html.ts";
import type { CoupasRead } from "./board-coupas.ts";
import { COUPAS_STYLE, coupasPane, coupasTab } from "./board-coupas-html.ts";
import type { LinksRead } from "./board-links-file.ts";
import { LINKS_STYLE, linksPane } from "./board-links-html.ts";
import type { LiveState } from "./board-live.ts";
import { LIVE_STYLE } from "./board-live-html.ts";
import { MACHINES_STYLE, machinesPane, machinesTab } from "./board-machines-html.ts";
import type { MachinesFile } from "./machines-collect.ts";
import { askAside } from "./board-office-hq.ts";
import { OFFICE_STYLE, officeTab } from "./board-office-html.ts";
import { DOCS_STYLE, docPane, docsTab } from "./board-docs-html.ts";
import { type DocsView, docsScope } from "./docs.ts";
import type { VaultView } from "./board-vault.ts";
import { VAULT_STYLE, vaultPane, vaultTab } from "./board-vault-html.ts";
import type { Idea } from "./board-ideas.ts";
import { IDEAS_STYLE, ideasPane, ideasTab } from "./board-ideas-html.ts";
import type { Entry } from "./ledger.ts";
import { LEDGER_STYLE, ledgerPane, ledgerTab } from "./board-ledger-html.ts";
import type { SheetsView } from "./board-sheets.ts";
import { SHEETS_STYLE, sheetHead, sheetPane, sheetsTab } from "./board-sheets-html.ts";
import type { Timeline } from "./board-timeline.ts";
import { TIMELINE_STYLE, timelinePane } from "./board-timeline-html.ts";
import { hrefOf, listPane, type View } from "./board-list-html.ts";
import { TAB_LABELS } from "./board-tab-labels.ts";
import { DETAIL_STYLE, detailPane, missionDetail, rowFace } from "./board-detail-html.ts";
import { MISSION_STYLE, missionCard, missionPane } from "./board-mission-html.ts";
import { PROJECTS_STYLE, projectPane, projectsList } from "./board-projects-html.ts";
import type { BoardState } from "./board-state.ts";
import type { Thread } from "./board-thread.ts";
import { esc, form, record } from "./board-thread-html.ts";
import { THEME_SCRIPT, THEME_STYLE } from "./board-theme.ts";
import { mergedView } from "./channel-source.ts";

export const REQUEST_MAX = 2000;

const STYLE = `.app{min-height:100dvh}.list{background:var(--list);padding:max(10px,env(safe-area-inset-top)) 8px 32px}
.pane{display:flex;flex-direction:column;min-height:100dvh;min-width:0}
.has-c .list{display:none}body:not(.has-c) .pane{display:none}
.sec{font-size:var(--fs-sm);font-weight:600;color:var(--muted);margin:14px 10px 2px}.sec .needs{color:var(--needs-t)}details.sec summary{cursor:pointer}
.row{display:flex;gap:10px;align-items:flex-start;padding:9px 10px;border-radius:var(--r-sm);color:var(--text)}a.row:hover,.row.on{background:var(--on)}
.rb{min-width:0;flex:1}.rt{display:flex;gap:8px;align-items:baseline}.rt b{font-weight:600;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rs{display:block;color:var(--muted);font-size:var(--fs-sm);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.proj{color:var(--muted)}
.ago{color:var(--muted);font-size:var(--fs-xs);white-space:nowrap}.pr,.repo{font-size:var(--fs-xs);color:var(--needs-t);white-space:nowrap}.repo{color:var(--muted);background:var(--panel);padding:0 6px;border-radius:var(--r-xs)}
.w.s-needs{color:var(--needs-t)}.w.s-unread{color:var(--green-t)}.w.s-working{color:var(--blue)}
.ic{flex:none;width:18px;height:18px;margin-top:2px;border-radius:50%;display:grid;place-items:center;font:700 12px/1 system-ui;color:#111}
.ic.s-needs{background:var(--needs)}.ic.h-error{background:var(--red)}.ic.s-unread{background:none}.ic.s-unread::after{content:"";width:9px;height:9px;border-radius:50%;background:var(--green)}
.ic.s-working:not(.h-error){border:2px solid var(--blue);border-right-color:transparent;animation:spin 1.4s linear infinite}
.ic.s-revisit:not(.h-error){border:2px solid var(--idle)}.ic.s-idle{background:none}.ic.s-idle::after{content:"";width:7px;height:7px;border-radius:50%;background:var(--idle)}
@keyframes spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.ic{animation:none!important}}
.rec-h{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:10px;padding:max(10px,env(safe-area-inset-top)) 14px 10px;
background:color-mix(in srgb,var(--bg) 90%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.back{font-size:20px;padding:2px 8px 2px 0;color:var(--muted)}.title{min-width:0;flex:1}.title b{font-weight:600;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.thread{flex:1;width:100%;max-width:800px;margin:0 auto;padding:16px 16px 8px;display:flex;flex-direction:column;gap:14px}
h3.needs{margin:0;font-size:var(--fs-md);color:var(--needs-t)}.msg{display:flex;flex-direction:column;overflow-wrap:anywhere}.msg.me{align-items:flex-end}
.bubble{background:var(--bubble);border-radius:var(--r-lg);padding:9px 14px;max-width:85%;white-space:pre-wrap}.text{white-space:pre-wrap}
.msg .meta{margin-top:3px}.meta.bad{color:var(--red)}.ev{margin:2px 0;font-size:var(--fs-sm);overflow-wrap:anywhere}
.work{color:var(--muted);font-size:var(--fs-sm)}.work summary{cursor:pointer;list-style:none}.work summary::before{content:"›";display:inline-block;margin-right:6px;transition:transform .15s}
.work[open] summary::before{transform:rotate(90deg)}.work pre{margin:6px 0 4px 10px;padding:8px 10px;border-left:2px solid var(--line);white-space:pre-wrap;
overflow-wrap:anywhere;font:12.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}.more summary{color:var(--link);cursor:pointer}
.prs summary{cursor:pointer;font-weight:600}.prs ul{margin:6px 0 0;padding-left:18px}.note{color:var(--muted);font-size:var(--fs-sm);margin:6px 10px}
.ask{background:color-mix(in srgb,var(--needs) 9%,var(--panel));border:1px solid color-mix(in srgb,var(--needs) 45%,transparent);border-radius:var(--r);padding:12px 14px;box-shadow:var(--sh-1)}
.asks .ask{overflow-wrap:anywhere}.proj-sec{margin:12px 2px 6px;font-size:var(--fs-sm);font-weight:600;color:var(--muted);overflow-wrap:anywhere}.proj-sec span{font-weight:400}
.guide{margin:4px 2px 8px;color:var(--needs-t);font-size:var(--fs-sm);font-weight:600}.atable{border:1px solid var(--line);border-radius:var(--r);overflow:hidden;background:var(--panel)}
.arow+.arow{border-top:1px solid var(--line)}.arow>summary{list-style:none;display:grid;grid-template-columns:1.4em minmax(0,3.6em) minmax(0,1fr) minmax(0,4.6em) 2.4em;gap:6px;align-items:center;padding:10px 8px;min-height:44px;box-sizing:border-box;cursor:pointer;font-size:var(--fs-sm)}.arow>summary::-webkit-details-marker{display:none}
.arow>summary>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.an{color:var(--needs-t);text-align:right}.aa,.ag{color:var(--muted)}.ag{text-align:right}.ar{color:var(--needs-t)}.arow[open]>summary{background:color-mix(in srgb,var(--needs) 9%,var(--panel))}.arow>.ask{border:0;border-radius:0;box-shadow:none}
.bulk{margin:0 0 8px}.bulk .primary{min-height:44px}.bnote{margin:6px 2px 0;font-size:var(--fs-sm)}.bulkd{max-width:min(92vw,560px);border:1px solid var(--line);border-radius:var(--r);background:var(--panel);color:inherit}.bulkd ol{max-height:50vh;overflow:auto;padding-left:20px;font-size:var(--fs-sm)}.bq{font-weight:700;margin:0 0 8px}
.ask.tidy .q{font-size:var(--fs-lg,1.05em);margin:0 0 4px}.ask.tidy .more{margin:0 0 8px;font-size:var(--fs-sm)}.ask.tidy .more summary{cursor:pointer;color:var(--muted)}.ask.tidy .recbtn{flex:1 1 100%;min-height:48px;font-weight:700;text-align:left;white-space:normal}.kicker{margin:0 0 4px;color:var(--needs-t);font-size:var(--fs-sm)}.q{font-weight:600;margin:0 0 6px}.ask .target{margin:0 0 6px;font-size:var(--fs-sm);color:var(--muted)}.opts{margin:0 0 10px;padding-left:20px}
.opts em{color:var(--needs-t);font-style:normal;font-size:var(--fs-xs)}fieldset{border:0;margin:0;padding:0;min-width:0}.buttons{display:flex;flex-wrap:wrap;gap:8px}
fieldset:disabled textarea{opacity:.45}fieldset:disabled button{background:var(--bubble);border-color:var(--line);color:var(--muted);cursor:not-allowed}
.sent{color:var(--green-t);font-weight:600;margin:8px 0 0}.fnote{margin:8px 0 0;font-size:var(--fs-sm);color:var(--muted)}.fnote.bad{color:var(--red)}
.flash{margin:8px 12px;border-radius:var(--r-sm);padding:9px 12px;background:color-mix(in srgb,var(--green) 18%,var(--bg))}.flash.bad{background:color-mix(in srgb,var(--red) 22%,var(--bg))}
.composer{position:sticky;bottom:0;padding:8px 12px max(12px,env(safe-area-inset-bottom));background:linear-gradient(transparent,var(--bg) 35%)}
.box{max-width:800px;margin:0 auto;display:flex;align-items:flex-end;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:var(--r-pill);padding:7px 7px 7px 16px}
.box textarea{flex:1;min-height:42px;max-height:40vh;resize:none;border:0;outline:0;background:transparent;color:var(--text);font:inherit;padding:9px 0;field-sizing:content}
.box button{flex:none;width:40px;min-width:40px;height:40px;min-height:40px;padding:0;border-radius:50%;background:var(--needs);border-color:var(--needs);color:#1b1200;font-size:var(--fs-lg)}
#news{position:fixed;left:50%;bottom:92px;transform:translateX(-50%);background:var(--needs);color:#1b1200;padding:6px 14px;border-radius:var(--r-pill);font-size:var(--fs-sm);z-index:6}
@media (min-width:768px){.app{display:grid;grid-template-columns:320px minmax(0,1fr)}.list{position:sticky;top:0;align-self:start;height:100dvh;overflow-y:auto;border-right:1px solid var(--line)}
.has-c .list{display:block}body:not(.has-c) .pane{display:flex}.back{display:none}}`;

const FLASH: Record<string, string> = {
  decide: "결정을 도리도라에게 보냈어요.",
  request: "도리도라에게 보냈어요. 답은 이 대화에 와요.",
  queued: "도리도라가 일하는 중이라 수신함에 넣었어요. 손이 비면 바로 전달돼요.",
  held: "전달이 확인되지 않았어요. 다시 누르지 말고 lead 화면을 확인해 주세요(dori inbox list lead).",
  failed: "도리도라에게 보내지 못했어요. 다시 보내 주세요.",
  backlog: "백로그에 반영했어요.",
  coupas: "기록했어요.",
  chan: "채널에 보냈어요.",
  cfailed: "채널로 보내지 못했어요. 잠시 뒤 다시 보내 주세요.",
};
const BAD_FLASH: ReadonlySet<string> = new Set(["held", "failed", "cfailed"]);

/** The notice of a write's answer, for a card board.js updates in place. */
export const flashNote = (key: string): { note: string; bad: boolean } => ({
  note: FLASH[key] ?? "",
  bad: BAD_FLASH.has(key),
});

/** `links`: the collected connection map, read only for the 연결 tab. */
export type PageOptions = {
  token: string | null;
  version: string;
  view: View;
  flash?: string;
  links?: LinksRead;
  /** The bots' state now, read only for the 지금 and 사무실 tabs. */
  live?: LiveState | null;
  /** The timelines, read only for the 일정 tab. */
  timelines?: Timeline[] | null;
  /** The 쿠파스 posts and what was posted, read only for the 쿠파스 tab. */
  coupas?: CoupasRead | null;
  /** The sheets and the open one, read only for the 시트 tab. */
  sheets?: SheetsView | null;
  /** The documents and the open one, read only for the 문서 tab. */
  docs?: DocsView | null;
  /** The idea cards, read only for the 아이디어 tab. */
  ideas?: Idea[] | null;
  /** The 장부 lines with their lanes' and bots' status, read only for the 장부 tab. */
  ledger?: Entry[] | null;
  /** The vault's index as the open 옵시디언 tab shows it. */
  vault?: VaultView | null;
  /** The last collection of the computers, read only for the 머신 tab. */
  machines?: MachinesFile | null;
  /** The messenger copies; "locked" when the viewer may not write (a DM or channel is shown only to a writer). */
  channels?: Sources;
};

/**
 * The board page: the row list beside (a phone: instead of) the selected row's record or mission, whose composer writes
 * to the lead.
 */
export function boardHtml(t: Thread, s: BoardState, now: number, o: PageOptions): string {
  const r = t.row;
  const mission = o.view.m ? s.missions.find((m) => m.id === o.view.m) : undefined;
  const vs = o.channels ?? null;
  const d = Array.isArray(vs) ? mergedView(vs) : null;
  const projView = o.view.tab === "proj" && !mission && !o.view.c;
  const chanView = o.view.tab === "chan" && !mission && !o.view.c;
  const picked = chanView ? openChannel(vs, o.view.d) : null;
  const proj = projView ? s.projects.find((g) => g.name === o.view.p) : undefined;
  const sheetView = o.view.tab === "sheets" && !mission && !o.view.c;
  const docView = o.view.tab === "docs" && !mission && !o.view.c;
  const ideaView = o.view.tab === "ideas" && !mission && !o.view.c;
  const ledgerOn = o.view.tab === "ledger" && !mission && !o.view.c;
  const officeView = o.view.tab === "office" && !mission;
  const open = Boolean(
    o.view.c ||
      mission ||
      picked ||
      proj ||
      (sheetView && o.sheets?.open) ||
      (docView && (o.docs?.open || o.docs?.missing)),
  );
  const linksView = o.view.tab === "map" && !open;
  const timeView = o.view.tab === "timeline" && !open;
  const coupasView = o.view.tab === "coupas" && !open;
  const vaultView = o.view.tab === "vault" && !open;
  const machView = o.view.tab === "machines" && !open;
  const bare =
    linksView ||
    timeView ||
    coupasView ||
    vaultView ||
    machView ||
    projView ||
    chanView ||
    sheetView ||
    docView ||
    ideaView ||
    ledgerOn;
  // A message from a mission is about its row the operator acts on, else its first bot or lane: the lead sees which.
  const about = mission
    ? (mission.needs ?? mission.actors.find((a) => /^(bot|lane|standing):/.test(a.id))?.id ?? "lead")
    : r.id;
  const flash =
    o.flash && FLASH[o.flash] ? `<p class="flash${BAD_FLASH.has(o.flash) ? " bad" : ""}">${FLASH[o.flash]}</p>` : "";
  const readOnly = o.token ? "" : `<p class="note">읽기 전용이에요. 허용된 계정·기기로 열어야 보낼 수 있어요.</p>`;
  const placeholder = mission
    ? `도리도라에게 이 미션 관련 메시지…`
    : r.id === "lead"
      ? "도리도라에게 메시지…"
      : `도리도라에게 ${r.title} 관련 메시지…`;
  const composer = form(
    "/request",
    o.token,
    `<input type="hidden" name="c" value="${esc(about)}"><div class="box"><textarea name="text" rows="1" maxlength="${REQUEST_MAX}" required placeholder="${esc(placeholder)}" aria-label="메시지"></textarea><button class="send" aria-label="보내기">↑</button></div>`,
    "composer",
  );
  const kst = new Date(now + 9 * 3_600_000).toISOString().slice(5, 16).replace("T", " ");
  const back = hrefOf(o.view, { c: null, m: null });
  const card = s.cards[r.id];
  // The header and the browser tab name what is open: the open document, else the tab.
  const title = esc(`도리 보드 · ${(docView && o.docs?.open?.title) || TAB_LABELS[o.view.tab]}`);
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1${sheetView ? ", maximum-scale=1, user-scalable=no" : ""}, viewport-fit=cover, interactive-widget=resizes-content">
<meta name="theme-color" content="#12181a" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#fbfbfa" media="(prefers-color-scheme: light)"><script>${THEME_SCRIPT}</script>
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="도리 보드"><meta name="board-version" content="${esc(o.version)}">${docsScope(o.view) ? `<meta name="board-scope" content="${esc(docsScope(o.view) ?? "")}">` : ""}
${
  docView
    ? `<link rel="manifest" href="/docs.webmanifest" crossorigin="use-credentials"><link rel="apple-touch-icon" href="/docs-icon-180.png">
<link rel="icon" href="/docs-icon-32.png" sizes="32x32"><link rel="icon" href="/docs-icon-192.png" sizes="192x192">`
    : `<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials"><link rel="apple-touch-icon" href="/icon-180.png">
<link rel="icon" href="/icon-32.png" sizes="32x32"><link rel="icon" href="/icon-16.png" sizes="16x16">`
}<title>${title}</title><style>${THEME_STYLE}${STYLE}${MISSION_STYLE}${DETAIL_STYLE}${LINKS_STYLE}${PROJECTS_STYLE}${AGENTS_STYLE}${LIVE_STYLE}${OFFICE_STYLE}${TIMELINE_STYLE}${COUPAS_STYLE}${SHEETS_STYLE}${DOCS_STYLE}${IDEAS_STYLE}${LEDGER_STYLE}${VAULT_STYLE}${MACHINES_STYLE}</style>
<script src="/board.js" defer></script>${sheetView ? sheetHead(o.sheets) : ""}</head><body${open ? ' class="has-c"' : ""}>
<div class="app${officeView ? " ofm" : linksView ? " lk" : ideaView ? " pj ix" : ledgerOn ? " pj lg" : docView ? " pj dc" : projView || chanView || sheetView || vaultView || machView ? " pj" : ""}">${bare ? "" : `<input class="dt" id="dt" type="checkbox"${officeView && o.view.d ? " checked" : ""} aria-label="${mission ? "참여" : "미션"} 패널"><label class="dtb" for="dt">${mission ? "참여" : "미션"}</label>`}
<aside class="list" aria-label="작업 목록"><header class="lh"><b>${title}</b><button class="thm" type="button" aria-label="화면 테마 바꾸기 (자동·라이트·다크)" title="화면 테마"></button><button class="ins" type="button" hidden>앱으로 설치</button><a class="meta" href="${esc(hrefOf(o.view))}">${kst} KST</a></header><p class="ins-ios" hidden>Safari 아래 공유 버튼을 누르고<br>'홈 화면에 추가'를 고르면 앱처럼 열려요.</p>
${open ? "" : flash}${readOnly}${listPane(t.rows, { ...s, links: o.links ?? null, live: o.live ?? null, timelines: o.timelines ?? null, ...(o.view.tab === "proj" ? { proj: projectsList(s, o.view, now) } : {}), ...(o.view.tab === "chan" ? { chan: channelsList(vs, s, o.view, now) } : {}), ...(o.view.tab === "coupas" ? { coupas: coupasTab(o.coupas ?? null, now, o.token) } : {}), ...(sheetView ? { sheets: sheetsTab(o.sheets ?? null, now, o.token) } : {}), ...(docView ? { docs: docsTab(o.docs ?? null) } : {}), ...(ideaView ? { ideas: ideasTab(o.ideas ?? [], o.view.p, o.token) } : {}), ...(ledgerOn ? { ledger: ledgerTab(o.ledger ?? []) } : {}), ...(vaultView && o.vault ? { vault: vaultTab(o.vault) } : {}), ...(machView ? { machines: machinesTab(o.machines ?? null, now) } : {}) }, o.view, now, mission || bare ? null : (o.view.c ?? "lead"), o.token)}</aside>
<main class="pane">${
    officeView
      ? officeTab(o.live ?? null, s.avatars, o.view.by !== "machine", {
          asks: s.checks,
          now,
          token: o.token,
          pick: o.view.d,
          by: o.view.by ?? null,
        })
      : linksView
        ? linksPane(o.links ?? null, s.avatars)
        : ideaView
          ? ideasPane(o.ideas ?? [], o.view.p, o.view.d, o.token)
          : ledgerOn
            ? ledgerPane(o.ledger ?? [], o.view.d, now)
            : sheetView
              ? sheetPane(o.sheets ?? null, o.token)
              : docView
                ? docPane(o.docs ?? null)
                : timeView
                  ? timelinePane(o.timelines ?? [])
                  : coupasView
                    ? coupasPane(o.coupas ?? null, now, o.token)
                    : vaultView && o.vault
                      ? vaultPane(o.vault)
                      : machView
                        ? machinesPane(o.machines ?? null, now)
                        : chanView
                          ? `${open ? flash : ""}${picked ? channelPane(picked[0], picked[1], s, o.token, now, back) : `<p class="note">채널을 고르면 메시지가 보여요.</p>`}`
                          : projView
                            ? `${open ? flash : ""}${(proj ?? s.projects[0]) ? projectPane((proj ?? s.projects[0])!, s, d, o.view, now, back, o.token) : `<p class="note">진행 중인 프로젝트가 없어요.</p>`}`
                            : `${open ? flash : ""}${mission ? missionPane(mission, now, back) : record(t, now, o.token, back, card ? missionCard(card, "inline") : "", rowFace(r, s.avatars))}
${composer}`
  }</main>${bare ? "" : `${mission ? missionDetail(mission) : officeView && o.view.d ? askAside(s.checks, o.view.d, now, o.token) : detailPane(r, card, s.routines, s.missions, now, s.avatars)}<label class="dts" for="dt" aria-hidden="true"></label>`}</div><a id="news" href="${esc(hrefOf(o.view))}" hidden>새 소식이 있어요 · 눌러서 보기</a>
</body></html>
`;
}
