import { DOCS_STYLE, docArticle } from "./board-docs-html.ts";
import { appAssets, SECURITY_HEADERS, text } from "./board-static.ts";
import { THEME_SCRIPT, THEME_STYLE } from "./board-theme.ts";
import { type Doc, type DocMeta, docsView, isDocId, readDoc } from "./docs.ts";

/** A page of the /app shell (docs/design/board-app.md): every path under /app without a file extension. */
export const isAppPage = (path: string): boolean => path === "/app" || /^\/app\/[^.]*$/.test(path);

/** The /app JSON reads: answered only to a writer, as /api/board is (docs/design/board-app.md 2.3). */
export const isAppApi = (path: string): boolean => path.startsWith("/api/v1/");

/**
 * The /app shell's one HTML page: the board's theme (its colors and the light/dark choice), the 문서 article style the
 * shell draws documents with, and the bundle manifest.json names. The client routes every /app path itself.
 */
export function appPage(): Response {
  const m = appAssets();
  if (m === null) return text("the /app bundle is not built: bun run build:app", 503);
  const css = m.css.map((href) => `<link rel="stylesheet" href="${href}">`).join("");
  const html =
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">` +
    `<title>도리 보드</title><link rel="icon" href="/icon-32.png"><script>${THEME_SCRIPT}</script>` +
    `${css}<style>${THEME_STYLE}${DOCS_STYLE}</style></head>` +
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

/** The 문서 list (`/api/v1/docs?p=`) and one document (`/api/v1/docs/<id>`); null for any other path. */
export function appApi(home: string, url: URL): Response | null {
  if (url.pathname === "/api/v1/docs") {
    const { list, projects, p } = docsView(home, url.searchParams.get("p"), null);
    return Response.json({ list: list.map(metaOf), projects, p }, { headers: SECURITY_HEADERS });
  }
  const one = /^\/api\/v1\/docs\/([^/]+)$/.exec(url.pathname);
  if (!one) return null;
  const doc = isDocId(one[1]!) ? readDoc(home, one[1]!) : null;
  return doc ? Response.json(docOf(doc), { headers: SECURITY_HEADERS }) : text("no such document", 404);
}
