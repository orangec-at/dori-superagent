import { THEME_STYLE } from "./board-theme.ts";
import { openuiAssets, text } from "./board-static.ts";
import { esc } from "./board-thread-html.ts";
import { docAssetResponse } from "./doc-assets.ts";
import { boardBase, isDocId, readDoc } from "./docs.ts";
import { renderMd } from "./docs-md.ts";

/**
 * An HTML artifact document is drawn in its own frame: GET /docs/frame/<id>/ answers the author's page, and
 * /docs/frame/<id>/assets/<name> its pictures, so `<img src="assets/x.png">` works as written. The page runs sandboxed
 * (scripts and popups only, an opaque origin: no cookies, no board API, no same-origin reach into the board) under a
 * CSP that allows no network at all but its own pictures and data: URLs. It gets the board's color variables,
 * phone-safe defaults, a script that tells the board its height (assets/board/doc-frame.js sets the frame to it) and
 * `<base target="_blank">`: a link opens in a new tab (most sites refuse to be framed), an in-page #anchor scrolls the
 * board to its target (LINKS).
 */
/** An HTML document's sandbox, the iframe attribute and the CSP alike: no allow-same-origin, no allow-top-navigation. */
export const DOC_SANDBOX = "allow-scripts allow-popups allow-popups-to-escape-sandbox";
const FRAME_PATH = /^\/docs\/frame\/([^/]+)\/(?:assets\/([^/]+))?$/;
/** A markdown document's n-th ```openui block, drawn alone in a frame of its own (openuiPage). */
const OUI_PATH = /^\/docs\/oui\/([^/]+)\/(\d{1,4})$/;

/** The board's tokens (--bg, --text, --blue ... in light and dark), the part of THEME_STYLE before its element rules. */
const THEME_VARS = THEME_STYLE.slice(0, THEME_STYLE.indexOf("\n*{"));
const BASE =
  "*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--text);" +
  "font:16px/1.6 var(--font);word-break:keep-all;overflow-wrap:break-word}img,svg,video,canvas{max-width:100%;height:auto}" +
  "pre{overflow-x:auto}table{max-width:100%}";
const HEIGHT =
  "(()=>{const s=()=>parent.postMessage({doriDocHeight:Math.ceil(document.documentElement.scrollHeight)},'*');" +
  "addEventListener('load',s);new ResizeObserver(s).observe(document.documentElement)})()";
/**
 * Under <base target="_blank">: an in-page #anchor and a javascript: link stay in the frame, and a new tab gets no
 * handle on it. The frame is as tall as its page, so an #anchor scrolls the board instead: once the page's own scripts
 * had the click and did not take it, the target's place in the page goes to the board as {doriDocAnchor: y}
 * (assets/board/doc-frame.js). A target is an id (getElementById: one starting with a digit too) or else a name.
 */
const LINKS =
  "addEventListener('click',e=>{const a=e.target instanceof Element&&e.target.closest('a[href]');if(!a)return;" +
  "if(a.getAttribute('href').startsWith('#')||a.protocol==='javascript:'){if(!a.target)a.target='_self'}" +
  "else a.relList.add('noopener')},true);" +
  "addEventListener('click',e=>{const a=!e.defaultPrevented&&e.target instanceof Element&&e.target.closest('a[href]');" +
  "const h=a&&a.getAttribute('href');if(!h||!h.startsWith('#'))return;let k=h.slice(1);try{k=decodeURIComponent(k)}catch{}" +
  "const t=k&&(document.getElementById(k)||document.getElementsByName(k)[0]);if(!t)return;e.preventDefault();" +
  "parent.postMessage({doriDocAnchor:Math.round(t.getBoundingClientRect().top+scrollY)},'*')})";
const PRELUDE =
  '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  `<style>${THEME_VARS}\n${BASE}</style><script>${HEIGHT};${LINKS}</script>`;
/** The author's own <base target> wins: the first one in the document is the one a link follows. */
const AUTHOR_TARGET = /<base\s[^>]*\btarget\s*=/i;

/** The author's page with the prelude first in its <head> (made when missing), standards mode kept. */
export function framed(body: string): string {
  const prelude = AUTHOR_TARGET.test(body) ? PRELUDE : `${PRELUDE}<base target="_blank">`;
  const head = /<head(\s[^>]*)?>/i.exec(body);
  if (head) return body.slice(0, head.index + head[0].length) + prelude + body.slice(head.index + head[0].length);
  const html = /<html(\s[^>]*)?>/i.exec(body);
  if (html)
    return `${body.slice(0, html.index + html[0].length)}<head>${prelude}</head>${body.slice(html.index + html[0].length)}`;
  return `<!doctype html><html><head>${prelude}</head><body>${body}</body></html>`;
}

/** The frame's CSP: nothing from the network but Google Fonts, inline style and script, pictures only from this document's
 * assets; a link may open a new tab, outside the sandbox (the iframe's own sandbox attribute says the same). */
export function frameCsp(home: string, origin: string, id: string): string {
  const assets = origins(home, origin).map((o) => `${o}/docs/frame/${id}/assets/`);
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    `img-src data: ${assets.join(" ")}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
    `sandbox ${DOC_SANDBOX}`,
  ].join("; ");
}

const origins = (home: string, origin: string): string[] => [...new Set([origin, boardBase(home)].filter(Boolean))];

/**
 * An ```openui block's frame: the OpenUI Lang source as a data block (JSON with every `<` escaped, so no `</script>`
 * ends it), shown as text until assets/board/doc-openui.js draws it with the board's own OpenUI bundle; a block it
 * cannot draw keeps the text with a short note.
 */
export function openuiPage(src: string): string {
  const a = openuiAssets();
  const data = JSON.stringify(src).replace(/</g, "\\u003c");
  const files = a
    ? `<link rel="stylesheet" href="${esc(`${a.css}?v=${a.v}`)}"><script src="${esc(`${a.js}?v=${a.v}`)}" defer></script>` +
      `<script src="/doc-openui.js?v=${esc(a.v)}" defer></script>`
    : "";
  return (
    '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    `<style>${THEME_VARS}\n${BASE}body{background:transparent}.src{margin:0;padding:12px 14px;border:1px solid var(--line);` +
    "border-radius:8px;font:13px/1.6 ui-monospace,monospace;white-space:pre}.err{margin:6px 0 0;font-size:13px;color:var(--muted)}" +
    `.drawn .src,.drawn .err{display:none}</style>${files}</head><body><div id="oui"></div><pre class="src">${esc(src)}</pre>` +
    `<p class="err" hidden>그리지 못했어요 (OpenUI)</p><script type="application/openui" id="oui-src">${data}</script></body></html>`
  );
}

/** The ```openui frame's CSP: the board's OpenUI bundle, its stylesheet and doc-openui.js, and no network at all. */
export function openuiCsp(home: string, origin: string): string {
  const at = (path: string): string =>
    origins(home, origin)
      .map((o) => `${o}${path}`)
      .join(" ");
  return [
    "default-src 'none'",
    `script-src ${at("/vendor/openui-bundle.min.js")} ${at("/doc-openui.js")}`,
    `style-src ${at("/vendor/openui-styles.css")} 'unsafe-inline'`,
    "img-src data:",
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
    "sandbox allow-scripts",
  ].join("; ");
}

const FRAME_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
};

/** GET /docs/asset (a markdown document's picture), /docs/frame/<id>/[assets/<name>] (an HTML document) and
 * /docs/oui/<id>/<n> (a markdown document's n-th ```openui block). */
export function docsResponse(home: string, url: URL): Response {
  if (url.pathname === "/docs/asset") return docAssetResponse(home, url.searchParams, isDocId);
  const oui = OUI_PATH.exec(url.pathname);
  if (oui) {
    const doc = isDocId(oui[1]!) ? readDoc(home, oui[1]!) : null;
    const src = doc?.kind === "md" ? renderMd(doc.body, doc.id).oui[Number(oui[2])] : undefined;
    if (src === undefined) return text("not found", 404);
    return new Response(openuiPage(src), {
      headers: { ...FRAME_HEADERS, "content-security-policy": openuiCsp(home, url.origin) },
    });
  }
  const m = FRAME_PATH.exec(url.pathname);
  if (!m) return text("not found", 404);
  const [, id, asset] = m as unknown as [string, string, string | undefined];
  if (asset !== undefined) return docAssetResponse(home, new URLSearchParams({ d: id, f: asset }), isDocId);
  const doc = readDoc(home, id);
  if (doc?.kind !== "html") return text("not found", 404);
  return new Response(framed(doc.body), {
    headers: { ...FRAME_HEADERS, "content-security-policy": frameCsp(home, url.origin, id) },
  });
}
