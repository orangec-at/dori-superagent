import { pileApi } from "./board-app-pile.ts";
export { appSent } from "./board-app-pile.ts";
import { sianApi, tabApi } from "./board-app-tabs.ts";
import { COUPAS_STYLE } from "./board-coupas-html.ts";
import { IDEAS_STYLE } from "./board-ideas-html.ts";
import { SHEETS_STYLE } from "./board-sheets-html.ts";
import { PLAN_STYLE } from "./board-plan-html.ts";
import { channelPane, channelsList, openChannel, type Sources } from "./board-channels-html.ts";
import { DOCS_STYLE, docArticle } from "./board-docs-html.ts";
import { LEDGER_STYLE } from "./board-ledger-html.ts";
import { readLinks } from "./board-links-file.ts";
import { composer } from "./board-html.ts";
import { hrefOf, listPane, viewOf } from "./board-list-html.ts";
import { AGENTS_STYLE } from "./board-agents-html.ts";
import { DETAIL_STYLE, missionDetail, rowFace } from "./board-detail-html.ts";
import { PROJECTS_STYLE, projectPane, projectsList } from "./board-projects-html.ts";
import { mergedView } from "./channel-source.ts";
import { FRAME_STYLE, LAYOUT_STYLE } from "./board-layout.ts";
import { MISSION_STYLE, missionCard, missionPane } from "./board-mission-html.ts";
import { type Thread, threadOf } from "./board-thread.ts";
import type { Store } from "./store.ts";
import { record } from "./board-thread-html.ts";
import { LINKS_STYLE, linksList, linksPane } from "./board-links-html.ts";
import { MACHINES_STYLE } from "./board-machines-html.ts";
import { markOpened } from "./asks.ts";
import { type OfficeReaders, tabLive } from "./board-lead-live.ts";
import type { LiveState } from "./board-live.ts";
import { LIVE_STYLE, liveTab } from "./board-live-html.ts";
import { askAside, officeNav } from "./board-office-hq.ts";
import { OFFICE_STYLE, officeTab } from "./board-office-html.ts";
import { type BoardState, boardState } from "./board-state.ts";
import { appAssets, SECURITY_HEADERS, text } from "./board-static.ts";
import { THEME_SCRIPT, THEME_STYLE } from "./board-theme.ts";
import { TIMELINE_STYLE } from "./board-timeline-html.ts";
import { vaultView } from "./board-vault.ts";
import { VAULT_STYLE, vaultPane, vaultTab } from "./board-vault-html.ts";
import { type Doc, type DocMeta, docsView, isDocId, readDoc } from "./docs.ts";
import type { VaultSource } from "./vault-index.ts";

/** A page of the /app shell (docs/design/board-app.md): every path under /app without a file extension. */
export const isAppPage = (path: string): boolean => path === "/app" || /^\/app\/[^.]*$/.test(path);

/** The /app JSON reads: answered only to a writer, as /api/board is (docs/design/board-app.md 2.3). */
export const isAppApi = (path: string): boolean => path.startsWith("/api/v1/");

/** The one /app read under the wider reader check instead (the 옵시디언 tab, as on `/`). */
export const isReaderApi = (path: string): boolean => path === "/api/v1/vault";

/**
 * The /app shell's one HTML page: the board's theme (its colors and the light/dark choice), the styles of the tabs it
 * draws as the old board does (문서, 장부, 머신, 일정, 연결, 옵시디언, 쿠파스, 계획), and the bundle manifest.json names. The client routes every /app path itself.
 */
export function appPage(): Response {
  const m = appAssets();
  if (m === null) return text("the /app bundle is not built: bun run build:app", 503);
  const css = m.css.map((href) => `<link rel="stylesheet" href="${href}">`).join("");
  const html =
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">` +
    `<title>도리 보드</title><link rel="icon" href="/icon-32.png"><link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">` +
    `<link rel="apple-touch-icon" href="/icon-180.png"><script>${THEME_SCRIPT}</script>` +
    `<style>${THEME_STYLE}${DOCS_STYLE}${LEDGER_STYLE}${MACHINES_STYLE}${TIMELINE_STYLE}${LINKS_STYLE}${VAULT_STYLE}${COUPAS_STYLE}${PLAN_STYLE}${IDEAS_STYLE}${SHEETS_STYLE}${TALK_STYLE}</style>${css}</head>` +
    `<body><div id="root"></div><script type="module" src="${m.js}"></script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", ...SECURITY_HEADERS } });
}

/**
 * 확인 필요, 작업, a conversation and the 돌아가는 것 tabs (미션, 에이전트, PR, 프로젝트) draw with the old board's own rules
 * (rows, ask cards, the record, the message box, mission and project panes), nested under their `.talk` box so they reach
 * nothing else in the app.
 */
const TALK_STYLE = `.talk{${FRAME_STYLE}${LAYOUT_STYLE}${MISSION_STYLE}${DETAIL_STYLE}${PROJECTS_STYLE}${AGENTS_STYLE}${LIVE_STYLE}${OFFICE_STYLE}}`;

/** The fields a document row shows: the stored file's other contents never leave the server. */
const metaOf = (d: DocMeta): DocMeta => ({
  id: d.id,
  title: d.title,
  date: d.date,
  kind: d.kind,
  ...(d.project ? { project: d.project } : {}),
  ...(d.summary ? { summary: d.summary } : {}),
});

/**
 * One document: markdown as the article the 문서 tab draws (renderMd, its table of contents) and the scripts it needs;
 * an HTML artifact only as the address of its sandboxed frame, never its HTML, with the script that sizes the frame.
 */
const docOf = (d: Doc): object =>
  d.kind === "html"
    ? { ...metaOf(d), frame: `/docs/frame/${d.id}/`, scripts: docArticle(d).scripts }
    : { ...metaOf(d), ...docArticle(d) };

/**
 * What the drawn reads need beyond DORI_HOME: the board's state (avatars, asks, the projects and bots a channel belongs
 * to), a row's record (`thread`, the lead's for an unknown id), the writer's CSRF token for the forms they carry, its
 * vault if any, and for 채널 the messenger copies a writer sees.
 */
export type AppReads = {
  now: number;
  state: () => BoardState;
  thread: (c: string) => Thread;
  token: string;
  vault: VaultSource | null;
  sources: Sources;
  /** The bots (and on 사무실 the lead's seat and teams) as tabLive reads them for /api/v1/live and /office, else null. */
  live: LiveState | null;
};

/** The 확인 필요 and 작업 lists as the old tab draws them (`proj`, `f`, the open row `c`), their links in the old form. */
function listApi(tab: "asks" | "work", url: URL, x: AppReads): object {
  const c = url.searchParams.get("c");
  const v = viewOf(new URLSearchParams([...url.searchParams, ["tab", tab]]));
  const [, list] = listPane(x.thread("lead").rows, x.state(), { ...v, c: null, m: null }, x.now, c, x.token);
  return { list };
}

const decoded = (s: string): string | null => {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
};

/**
 * The 돌아가는 것 tabs as the old ones draw them: 미션 (`m`, the open mission with who takes part), 에이전트, PR (`c`, the
 * open row) and 프로젝트 (`p`, `k`: the project open, its first when none is picked, with its task forms for the writer).
 */
function runApi(tab: "mission" | "agent" | "pr" | "proj", url: URL, x: AppReads): object {
  const v = viewOf(new URLSearchParams([...url.searchParams, ["tab", tab]]));
  const s = x.state();
  if (tab === "proj") {
    const g = s.projects.find((p) => p.name === v.p) ?? s.projects[0];
    const d = Array.isArray(x.sources) ? mergedView(x.sources) : null;
    const back = hrefOf(v, { c: null, m: null });
    const pane = g ? projectPane(g, s, d, v, x.now, back, x.token) : `<p class="note">진행 중인 프로젝트가 없어요.</p>`;
    return { list: projectsList(s, v, x.now), pane };
  }
  const [, list] = listPane(x.thread("lead").rows, s, v, x.now, tab === "pr" ? v.c : null, x.token);
  if (tab !== "mission") return { list };
  const m = v.m ? s.missions.find((y) => y.id === v.m) : undefined;
  return m
    ? { list, pane: missionPane(m, x.now, hrefOf(v, { m: null })), side: missionDetail(m) }
    : { list, pane: "", side: "" };
}

const RUN = ["mission", "agent", "pr", "proj"] as const;

/**
 * A row's record and its message box (`/api/v1/thread/<c>?f=`), null for an id with no record (an ask, a gone lane);
 * its ← goes back to the 작업 list under the same filter.
 */
function threadApi(c: string, f: string | null, x: AppReads): object | null {
  const t = x.thread(c);
  if (t.row.id !== c) return null;
  const s = x.state();
  const card = s.cards[c];
  const back = hrefOf(viewOf(new URLSearchParams(f ? { f } : {})));
  const pane = record(t, x.now, x.token, back, card ? missionCard(card, "inline") : "", rowFace(t.row, s.avatars));
  return { title: t.row.title, pane, composer: composer(c, c === "lead" ? null : t.row.title, x.token) };
}

/**
 * The 연결 map (`/api/v1/map`) and the 옵시디언 view (`/api/v1/vault?q=&n=&f=`): the old tab's own HTML, escaped there,
 * as its list (a phone) and its wide pane, as the 문서 tab sends its article. The vault is read only after the reader check.
 */
function drawnApi(home: string, url: URL, x: AppReads): object | null {
  if (url.pathname === "/api/v1/map") {
    const read = readLinks(home);
    const { avatars } = x.state();
    return { list: linksList(read, avatars), pane: linksPane(read, avatars) };
  }
  if (url.pathname === "/api/v1/chan") {
    // The old tab's list and the open channel (`d`), its links still in the old board's form (/?tab=chan&d=).
    const d = url.searchParams.get("d");
    const v = viewOf(new URLSearchParams({ tab: "chan", ...(d ? { d } : {}) }));
    const s = x.state();
    const picked = openChannel(x.sources, v.d);
    const pane = picked ? channelPane(picked[0], picked[1], s, x.token, x.now, hrefOf(v, { d: null })) : "";
    return { list: channelsList(x.sources, s, v, x.now), pane };
  }
  if (url.pathname === "/api/v1/live") return { list: liveTab(x.live, x.state().avatars, x.now) };
  if (url.pathname === "/api/v1/office") {
    // Reading never marks an ask opened: the app sends POST /api/v1/office/opened for the one it shows (`d`).
    const v = viewOf(new URLSearchParams([...url.searchParams, ["tab", "office"]]));
    const s = x.state();
    const agenda = { asks: s.checks, now: x.now, token: x.token, pick: v.d, by: v.by ?? null };
    const pane = officeTab(x.live, s.avatars, v.by !== "machine", agenda);
    const side = v.d ? askAside(s.checks, v.d, x.now, x.token) : "";
    return { list: officeNav(x.live, s.checks), pane, side, csrf: x.token };
  }
  if (url.pathname === "/api/v1/asks" || url.pathname === "/api/v1/work")
    return listApi(url.pathname === "/api/v1/asks" ? "asks" : "work", url, x);
  const run = RUN.find((t) => url.pathname === `/api/v1/${t}`);
  if (run) return runApi(run, url, x);
  if (url.pathname !== "/api/v1/vault") return null;
  const v = vaultView(x.vault, url.searchParams, true, x.now);
  return { kind: v.kind, list: vaultTab(v), pane: vaultPane(v) };
}

const APP_WRITES = ["chan", "decide", "request", "backlog", "coupas", "plan", "ideas"] as const;

/**
 * The write a POST to `path` is when the /app sends it (docs/design/board-app.md 2.3): POST /api/v1/<kind> for the old
 * board's writes it shares, answered `{result}`, and POST /api/v1/office/opened, which has no old form.
 */
export const appWrite = (path: string): (typeof APP_WRITES)[number] | "opened" | undefined =>
  path === "/api/v1/office/opened" ? "opened" : APP_WRITES.find((k) => path === `/api/v1/${k}`);

/**
 * The /app's 사무실 marks an ask opened by this explicit send (POST /api/v1/office/opened, after write()'s checks);
 * on `/` its GET still does (docs/design/board-app.md 2.3).
 */
export function openedPost(home: string, now: number, form: URLSearchParams): Response {
  markOpened(home, form.get("id") ?? "", now);
  return Response.json({ result: "sent" }, { headers: SECURITY_HEADERS });
}

/**
 * The 문서 list (`/api/v1/docs?p=`), one document (`/api/v1/docs/<id>`), the file tabs and 시안판 (board-app-tabs.ts) and
 * the drawn ones; 지금 and 사무실 read the bots through `office` as `/` does.
 */
export async function appApi(
  store: Store,
  url: URL,
  r: Omit<AppReads, "state" | "thread" | "live"> & { office: OfficeReaders | undefined },
): Promise<Response | null> {
  const home = store.root;
  let s: BoardState | undefined;
  const state = (): BoardState => (s ??= boardState(store, r.now));
  const on = url.pathname === "/api/v1/live" ? "live" : url.pathname === "/api/v1/office" ? "office" : "";
  const live = on ? await tabLive(on, store, r.now, r.office) : null;
  const x: AppReads = { ...r, live, state, thread: (c) => threadOf(store, state(), c) };
  if (url.pathname.startsWith("/api/v1/sian")) return sianApi(home, url);
  const tab = tabApi(home, url.pathname, x.now) ?? pileApi(home, url, x) ?? drawnApi(home, url, x);
  if (tab) return Response.json(tab, { headers: SECURITY_HEADERS });
  if (url.pathname === "/api/v1/docs") {
    const { list, projects, p } = docsView(home, url.searchParams.get("p"), null);
    return Response.json({ list: list.map(metaOf), projects, p }, { headers: SECURITY_HEADERS });
  }
  const c = /^\/api\/v1\/thread\/([^/]+)$/.exec(url.pathname);
  if (c) {
    const id = decoded(c[1]!);
    const t = id === null ? null : threadApi(id, url.searchParams.get("f"), x);
    return t ? Response.json(t, { headers: SECURITY_HEADERS }) : text("no such conversation", 404);
  }
  const one = /^\/api\/v1\/docs\/([^/]+)$/.exec(url.pathname);
  if (!one) return null;
  const doc = isDocId(one[1]!) ? readDoc(home, one[1]!) : null;
  return doc ? Response.json(docOf(doc), { headers: SECURITY_HEADERS }) : text("no such document", 404);
}
