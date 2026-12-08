import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The headers on every page and answer of the board's own (the icons and bundles above carry their own). */
export const SECURITY_HEADERS = {
  "content-security-policy":
    "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src 'self'; media-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  // no-referrer would make the browser send `Origin: null` on the board's own form posts, failing the same-origin check.
  "referrer-policy": "same-origin",
  "cache-control": "no-store",
};

export const text = (body: string, status: number): Response =>
  new Response(`${body}\n`, { status, headers: { "content-type": "text/plain; charset=utf-8", ...SECURITY_HEADERS } });

const STATIC: Record<string, [string, string]> = {
  "/icon-180.png": ["icon-180.png", "image/png"],
  "/icon-192.png": ["icon-192.png", "image/png"],
  "/icon-512.png": ["icon-512.png", "image/png"],
  "/docs-icon-32.png": ["docs-icon-32.png", "image/png"],
  "/docs-icon-180.png": ["docs-icon-180.png", "image/png"],
  "/docs-icon-192.png": ["docs-icon-192.png", "image/png"],
  "/docs-icon-512.png": ["docs-icon-512.png", "image/png"],
  "/board.js": ["board.js", "text/javascript; charset=utf-8"],
  "/doc-mermaid.js": ["doc-mermaid.js", "text/javascript; charset=utf-8"],
  "/doc-frame.js": ["doc-frame.js", "text/javascript; charset=utf-8"],
  "/doc-fold.js": ["doc-fold.js", "text/javascript; charset=utf-8"],
};
const ASSETS = join(import.meta.dir, "..", "assets", "board");
/** The 시트 editor's bundle (bun run build:sheets): sheets.js, sheets.css and the chunks sheets.js imports on demand. */
const SHEETS = join(ASSETS, "sheets");
const SHEET_FILE = /^\/sheets\/([\w-]+)\.(js|css)$/;
const TYPES: Record<string, string> = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };
/** Third-party bundles kept as they are (assets/board/vendor/README.md); the 문서 tab's mermaid is the one. */
const VENDOR = join(ASSETS, "vendor");
const MERMAID = "mermaid.min.js";
/** The bundles are megabytes and tailscale serve does not compress: each file is gzipped once and kept. */
const gzipped = new Map<string, Uint8Array<ArrayBuffer>>();
let version: string | null | undefined;
let mermaidVersion: string | null | undefined;

/** A hash of sheets.js and sheets.css the page puts in their URLs, so a new build is fetched; null when not built. */
export function sheetsAssets(): string | null {
  if (version === undefined) {
    try {
      const both = Buffer.concat([readFileSync(join(SHEETS, "sheets.js")), readFileSync(join(SHEETS, "sheets.css"))]);
      version = Bun.hash(both).toString(36);
    } catch {
      version = null;
    }
  }
  return version;
}

/** The URL of the mermaid bundle with a hash of it, so a new one is fetched; null when the file is missing. */
export function mermaidSrc(): string | null {
  if (mermaidVersion === undefined) {
    try {
      mermaidVersion = Bun.hash(readFileSync(join(VENDOR, MERMAID))).toString(36);
    } catch {
      mermaidVersion = null;
    }
  }
  return mermaidVersion === null ? null : `/vendor/${MERMAID}?v=${mermaidVersion}`;
}

function bundleFile(file: string, type: string, req: Request): Response | null {
  let body = gzipped.get(file);
  if (!body) {
    try {
      body = Bun.gzipSync(readFileSync(file));
    } catch {
      return null;
    }
    gzipped.set(file, body);
  }
  // Every URL carries the file's hash or the chunk's own name, so a file never changes under its URL.
  const headers = {
    "content-type": type,
    "x-content-type-options": "nosniff",
    "cache-control": "max-age=31536000, immutable",
  };
  return (req.headers.get("accept-encoding") ?? "").includes("gzip")
    ? new Response(body, { headers: { ...headers, "content-encoding": "gzip", vary: "accept-encoding" } })
    : new Response(Bun.file(file), { headers: { ...headers, vary: "accept-encoding" } });
}

/** The board's icons, its scripts, the 시트 editor's bundle and the mermaid bundle, or null for any other path. */
export function staticResponse(path: string, req: Request): Response | null {
  const sheet = SHEET_FILE.exec(path);
  if (sheet) return bundleFile(join(SHEETS, `${sheet[1]}.${sheet[2]}`), TYPES[sheet[2]!]!, req);
  if (path === `/vendor/${MERMAID}`) return bundleFile(join(VENDOR, MERMAID), TYPES["js"]!, req);
  const asset = STATIC[path];
  return asset
    ? new Response(Bun.file(join(ASSETS, asset[0])), {
        headers: { "content-type": asset[1], "x-content-type-options": "nosniff" },
      })
    : null;
}
