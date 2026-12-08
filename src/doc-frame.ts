import { THEME_STYLE } from "./board-theme.ts";
import { text } from "./board-static.ts";
import { docAssetResponse } from "./doc-assets.ts";
import { boardBase, isDocId, readDoc } from "./docs.ts";

/**
 * An HTML artifact document is drawn in its own frame: GET /docs/frame/<id>/ answers the author's page, and
 * /docs/frame/<id>/assets/<name> its pictures, so `<img src="assets/x.png">` works as written. The page runs sandboxed
 * (scripts only, an opaque origin: no cookies, no board API, no same-origin reach into the board) under a CSP that
 * allows no network at all but its own pictures and data: URLs. It gets the board's color variables, phone-safe
 * defaults and a script that tells the board its height (assets/board/doc-frame.js sets the frame to it).
 */
const FRAME_PATH = /^\/docs\/frame\/([^/]+)\/(?:assets\/([^/]+))?$/;

/** The board's tokens (--bg, --text, --blue ... in light and dark), the part of THEME_STYLE before its element rules. */
const THEME_VARS = THEME_STYLE.slice(0, THEME_STYLE.indexOf("\n*{"));
const BASE =
  "*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--text);" +
  "font:16px/1.6 var(--font);word-break:keep-all;overflow-wrap:break-word}img,svg,video,canvas{max-width:100%;height:auto}" +
  "pre{overflow-x:auto}table{max-width:100%}";
const HEIGHT =
  "(()=>{const s=()=>parent.postMessage({doriDocHeight:Math.ceil(document.documentElement.scrollHeight)},'*');" +
  "addEventListener('load',s);new ResizeObserver(s).observe(document.documentElement)})()";
const PRELUDE =
  '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  `<style>${THEME_VARS}\n${BASE}</style><script>${HEIGHT}</script>`;

/** The author's page with the prelude first in its <head> (made when missing), standards mode kept. */
export function framed(body: string): string {
  const head = /<head(\s[^>]*)?>/i.exec(body);
  if (head) return body.slice(0, head.index + head[0].length) + PRELUDE + body.slice(head.index + head[0].length);
  const html = /<html(\s[^>]*)?>/i.exec(body);
  if (html)
    return `${body.slice(0, html.index + html[0].length)}<head>${PRELUDE}</head>${body.slice(html.index + html[0].length)}`;
  return `<!doctype html><html><head>${PRELUDE}</head><body>${body}</body></html>`;
}

/** The frame's CSP: nothing from the network but Google Fonts, inline style and script, pictures only from this document's assets. */
export function frameCsp(home: string, origin: string, id: string): string {
  const assets = [...new Set([origin, boardBase(home)].filter(Boolean))].map((o) => `${o}/docs/frame/${id}/assets/`);
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    `img-src data: ${assets.join(" ")}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
    "sandbox allow-scripts",
  ].join("; ");
}

/** GET /docs/asset (a markdown document's picture) and /docs/frame/<id>/[assets/<name>] (an HTML document). */
export function docsResponse(home: string, url: URL): Response {
  if (url.pathname === "/docs/asset") return docAssetResponse(home, url.searchParams, isDocId);
  const m = FRAME_PATH.exec(url.pathname);
  if (!m) return text("not found", 404);
  const [, id, asset] = m as unknown as [string, string, string | undefined];
  if (asset !== undefined) return docAssetResponse(home, new URLSearchParams({ d: id, f: asset }), isDocId);
  const doc = readDoc(home, id);
  if (doc?.kind !== "html") return text("not found", 404);
  return new Response(framed(doc.body), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": frameCsp(home, url.origin, id),
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
    },
  });
}
