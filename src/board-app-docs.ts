import { docArticle } from "./board-docs-html.ts";
import { SECURITY_HEADERS, text } from "./board-static.ts";
import { AREAS } from "./doc-areas.ts";
import { pinnedFirst, readPins, setPin } from "./doc-pins.ts";
import { type Doc, type DocMeta, docsView, isDocId, readDoc } from "./docs.ts";

/** The fields a document row shows: the stored file's other contents never leave the server. */
const metaOf = (d: DocMeta): DocMeta => ({
  id: d.id,
  title: d.title,
  date: d.date,
  kind: d.kind,
  ...(d.project ? { project: d.project } : {}),
  ...(d.areas ? { areas: d.areas } : {}),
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
 * The 문서 list (`/api/v1/docs?p=`), its pinned documents first (doc-pins.ts) with the pins' `rev` and the writer's
 * `csrf` a pin is sent with and the `areas` its chips are drawn from, and one document (`/api/v1/docs/<id>`); null for
 * any other path. An unreadable pins file shows no pins and `rev` -1, which every pin is refused against.
 */
export function docsApi(home: string, url: URL, csrf: string): Response | null {
  if (url.pathname === "/api/v1/docs") {
    const { list, projects, p } = docsView(home, url.searchParams.get("p"), null);
    const { rev, ids } = readPins(home) ?? { rev: -1, ids: [] };
    const rows = pinnedFirst(list.map(metaOf), ids);
    const areas = AREAS.map(({ key, label }) => ({ key, label }));
    return Response.json({ list: rows, areas, projects, p, rev, csrf }, { headers: SECURITY_HEADERS });
  }
  const one = /^\/api\/v1\/docs\/([^/]+)$/.exec(url.pathname);
  if (!one) return null;
  const doc = isDocId(one[1]!) ? readDoc(home, one[1]!) : null;
  return doc ? Response.json(docOf(doc), { headers: SECURITY_HEADERS }) : text("no such document", 404);
}

/**
 * POST /api/v1/docs/pin (after board.ts write()'s writer, origin and CSRF checks): `id`, `on` 1 to pin or 0 to unpin,
 * `rev` the pins the page showed. Answers the pins as they are now; 409 when they changed since, 404 for no document.
 */
export function pinPost(
  home: string,
  form: URLSearchParams,
  out: { reject: (code: string, why: string, n: number) => Response; headers: Record<string, string> },
): Response {
  const id = form.get("id") ?? "";
  const rev = Number(form.get("rev") ?? "");
  if (!isDocId(id) || !Number.isInteger(rev)) return out.reject("pin", "bad pin", 400);
  const r = setPin(home, id, form.get("on") === "1", rev);
  if ("why" in r) return out.reject(r.code, r.why, r.status);
  return Response.json(r, { headers: out.headers });
}
