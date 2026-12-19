import { tabApi } from "./board-app-tabs.ts";
import { channelPane, channelsList, openChannel, type Sources } from "./board-channels-html.ts";
import { DOCS_STYLE, docArticle } from "./board-docs-html.ts";
import { LEDGER_STYLE } from "./board-ledger-html.ts";
import { readLinks } from "./board-links-file.ts";
import { hrefOf, viewOf } from "./board-list-html.ts";
import { LINKS_STYLE, linksList, linksPane } from "./board-links-html.ts";
import { MACHINES_STYLE } from "./board-machines-html.ts";
import type { BoardState } from "./board-state.ts";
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
 * draws as the old board does (문서, 장부, 머신, 일정, 연결, 옵시디언, 채널), and the bundle manifest.json names. The client routes every /app path itself.
 */
export function appPage(): Response {
  const m = appAssets();
  if (m === null) return text("the /app bundle is not built: bun run build:app", 503);
  const css = m.css.map((href) => `<link rel="stylesheet" href="${href}">`).join("");
  const html =
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">` +
    `<title>도리 보드</title><link rel="icon" href="/icon-32.png"><link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">` +
    `<link rel="apple-touch-icon" href="/icon-180.png"><script>${THEME_SCRIPT}</script>` +
    `<style>${THEME_STYLE}${DOCS_STYLE}${LEDGER_STYLE}${MACHINES_STYLE}${TIMELINE_STYLE}${LINKS_STYLE}${VAULT_STYLE}</style>${css}</head>` +
    `<body><div id="root"></div><script type="module" src="${m.js}"></script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", ...SECURITY_HEADERS } });
}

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
 * What the drawn reads need beyond DORI_HOME: the board's state (avatars, the projects and bots a channel belongs to), its
 * vault if any, and for 채널 the messenger copies a writer sees with the writer's CSRF token for the composer.
 */
export type AppReads = {
  now: number;
  state: () => BoardState;
  vault: VaultSource | null;
  chan: { sources: Sources; token: string };
};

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
    const picked = openChannel(x.chan.sources, v.d);
    const pane = picked ? channelPane(picked[0], picked[1], s, x.chan.token, x.now, hrefOf(v, { d: null })) : "";
    return { list: channelsList(x.chan.sources, s, v, x.now), pane };
  }
  if (url.pathname !== "/api/v1/vault") return null;
  const v = vaultView(x.vault, url.searchParams, true, x.now);
  return { kind: v.kind, list: vaultTab(v), pane: vaultPane(v) };
}

/** The 문서 list (`/api/v1/docs?p=`), one document (`/api/v1/docs/<id>`), the file tabs (board-app-tabs.ts) and the drawn ones. */
export function appApi(home: string, url: URL, x: AppReads): Response | null {
  const tab = tabApi(home, url.pathname, x.now) ?? drawnApi(home, url, x);
  if (tab) return Response.json(tab, { headers: SECURITY_HEADERS });
  if (url.pathname === "/api/v1/docs") {
    const { list, projects, p } = docsView(home, url.searchParams.get("p"), null);
    return Response.json({ list: list.map(metaOf), projects, p }, { headers: SECURITY_HEADERS });
  }
  const one = /^\/api\/v1\/docs\/([^/]+)$/.exec(url.pathname);
  if (!one) return null;
  const doc = isDocId(one[1]!) ? readDoc(home, one[1]!) : null;
  return doc ? Response.json(docOf(doc), { headers: SECURITY_HEADERS }) : text("no such document", 404);
}
