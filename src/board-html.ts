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
import { type Plan, weekOf } from "./board-plan.ts";
import { PLAN_STYLE, planPane, planTab } from "./board-plan-html.ts";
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
import { type QuotaAccount, QUOTA_STYLE, quotaHtml } from "./board-quotas.ts";
import { THEME_SCRIPT, THEME_STYLE } from "./board-theme.ts";
import { flashHtml } from "./board-flash.ts";
import { FRAME_STYLE, LAYOUT_STYLE } from "./board-layout.ts";
import { mergedView } from "./channel-source.ts";

export const REQUEST_MAX = 2000;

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
  /** The block plan, read only for the 계획 tab. */
  plan?: Plan | null;
  /** The 장부 lines with their lanes' and bots' status, read only for the 장부 tab. */
  ledger?: Entry[] | null;
  /** The vault's index as the open 옵시디언 tab shows it. */
  vault?: VaultView | null;
  /** The last collection of the computers, read only for the 머신 tab. */
  machines?: MachinesFile | null;
  /** The messenger copies; "locked" when the viewer may not write (a DM or channel is shown only to a writer). */
  channels?: Sources;
  /** The limits card, only for a writer; `quotasOpen` false when the operator folded it (the board-quotas cookie). */
  quotas?: QuotaAccount[] | null;
  quotasOpen?: boolean;
};

/** The message box under a record: a /request to the lead about `about`, named by `title` (null: the lead's own). */
export const composer = (about: string, title: string | null, token: string | null): string =>
  form(
    "/request",
    token,
    `<input type="hidden" name="c" value="${esc(about)}"><div class="box"><textarea name="text" rows="1" maxlength="${REQUEST_MAX}" required placeholder="${esc(title ? `도리도라에게 ${title} 관련 메시지…` : "도리도라에게 메시지…")}" aria-label="메시지"></textarea><button class="send" aria-label="보내기">↑</button></div>`,
    "composer",
  );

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
  const planView = o.view.tab === "plan" && !mission && !o.view.c;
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
    planView ||
    ledgerOn;
  // A message from a mission is about its row the operator acts on, else its first bot or lane: the lead sees which.
  const about = mission
    ? (mission.needs ?? mission.actors.find((a) => /^(bot|lane|standing):/.test(a.id))?.id ?? "lead")
    : r.id;
  const flash = flashHtml(o.flash);
  const kst = new Date(now + 9 * 3_600_000).toISOString().slice(5, 16).replace("T", " ");
  const back = hrefOf(o.view, { c: null, m: null });
  const card = s.cards[r.id];
  // The header and the browser tab name what is open: the open document, else the tab.
  const heading = esc((docView && o.docs?.open?.title) || TAB_LABELS[o.view.tab]);
  const title = `도리 보드 · ${heading}`;
  const [tabs, body] = listPane(
    t.rows,
    {
      ...s,
      links: o.links ?? null,
      live: o.live ?? null,
      timelines: o.timelines ?? null,
      ...(o.view.tab === "proj" ? { proj: projectsList(s, o.view, now) } : {}),
      ...(o.view.tab === "chan" ? { chan: channelsList(vs, s, o.view, now) } : {}),
      ...(o.view.tab === "coupas" ? { coupas: coupasTab(o.coupas ?? null, now, o.token) } : {}),
      ...(sheetView ? { sheets: sheetsTab(o.sheets ?? null, now, o.token) } : {}),
      ...(docView ? { docs: docsTab(o.docs ?? null) } : {}),
      ...(ideaView ? { ideas: ideasTab(o.ideas ?? [], o.view.p, o.token) } : {}),
      ...(planView && o.plan ? { plan: planTab(o.plan, o.token) } : {}),
      ...(ledgerOn ? { ledger: ledgerTab(o.ledger ?? []) } : {}),
      ...(vaultView && o.vault ? { vault: vaultTab(o.vault) } : {}),
      ...(machView ? { machines: machinesTab(o.machines ?? null, now) } : {}),
    },
    o.view,
    now,
    mission || bare ? null : (o.view.c ?? "lead"),
    o.token,
  );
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
}<title>${title}</title><style>${THEME_STYLE}${FRAME_STYLE}${QUOTA_STYLE}${MISSION_STYLE}${DETAIL_STYLE}${LINKS_STYLE}${PROJECTS_STYLE}${AGENTS_STYLE}${LIVE_STYLE}${OFFICE_STYLE}${TIMELINE_STYLE}${COUPAS_STYLE}${SHEETS_STYLE}${DOCS_STYLE}${IDEAS_STYLE}${PLAN_STYLE}${LEDGER_STYLE}${VAULT_STYLE}${MACHINES_STYLE}${LAYOUT_STYLE}</style>
<script src="/board.js" defer></script>${sheetView ? sheetHead(o.sheets) : ""}</head><body${open ? ' class="has-c"' : ""}>
<div class="app${officeView || linksView ? "" : " mk"}${officeView ? " ofm" : linksView ? " lk" : ideaView ? " pj ix" : planView ? " pj pl" : ledgerOn ? " pj lg" : docView ? " pj dc" : projView || chanView || sheetView || vaultView || machView || timeView || coupasView ? " pj" : ""}">${bare ? "" : `<input class="dt" id="dt" type="checkbox"${officeView && o.view.d ? " checked" : ""} aria-label="${mission ? "참여" : "미션"} 패널"><label class="dtb" for="dt">${mission ? "참여" : "미션"}</label><input class="cv" id="cv" type="checkbox"${open ? " checked" : ""} aria-label="도리도라 대화"><label class="cvb" for="cv">💬 도리도라 대화</label>`}
<aside class="list" aria-label="작업 목록"><div class="lnav"><header class="lh"><b><span class="brand">도리 보드 · </span>${heading}</b>${o.token ? "" : '<span class="rob" title="허용된 계정·기기로 열어야 보낼 수 있어요.">읽기 전용</span>'}<button class="thm" type="button" aria-label="화면 테마 바꾸기 (자동·라이트·다크)" title="화면 테마"></button><button class="ins" type="button" hidden>앱으로 설치</button><a class="meta" href="${esc(hrefOf(o.view))}"><span class="d">${kst.slice(0, 6)}</span>${kst.slice(6)}<span class="z"> KST</span></a></header><p class="ins-ios" hidden>Safari 아래 공유 버튼을 누르고<br>'홈 화면에 추가'를 고르면 앱처럼 열려요.</p>
${tabs}${o.quotas ? quotaHtml(o.quotas, o.quotasOpen ?? true) : ""}</div><div class="lbody">
${open ? "" : flash}${body}</div></aside>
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
          ? ideasPane(o.ideas ?? [], o.view.p, o.view.d, o.token, now)
          : planView && o.plan
            ? planPane(o.plan, weekOf(o.view.p), o.view.d, o.token, now)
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
${composer(about, mission ? "이 미션" : r.id === "lead" ? null : r.title, o.token)}`
  }</main>${bare ? "" : `${mission ? missionDetail(mission) : officeView && o.view.d ? askAside(s.checks, o.view.d, now, o.token) : detailPane(r, card, s.routines, s.missions, now, s.avatars)}<label class="dts" for="dt" aria-hidden="true"></label>`}</div><a id="news" href="${esc(hrefOf(o.view))}" hidden>새 소식이 있어요 · 눌러서 보기</a>
</body></html>
`;
}
