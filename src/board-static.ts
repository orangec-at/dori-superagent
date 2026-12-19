import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { THEME_SCRIPT_SRC } from "./board-theme.ts";

/** The headers on every page and answer of the board's own (the icons and bundles above carry their own). */
export const SECURITY_HEADERS = {
  "content-security-policy": `default-src 'none'; script-src 'self' ${THEME_SCRIPT_SRC}; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src 'self'; media-src 'self'; manifest-src 'self'; worker-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  "x-content-type-options": "nosniff",
  // no-referrer would make the browser send `Origin: null` on the board's own form posts, failing the same-origin check.
  "referrer-policy": "same-origin",
  "cache-control": "no-store",
};

export const text = (body: string, status: number): Response =>
  new Response(`${body}\n`, { status, headers: { "content-type": "text/plain; charset=utf-8", ...SECURITY_HEADERS } });

const STATIC: Record<string, [string, string]> = {
  "/icon-16.png": ["icon-16.png", "image/png"],
  "/icon-32.png": ["icon-32.png", "image/png"],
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
  "/doc-openui.js": ["doc-openui.js", "text/javascript; charset=utf-8"],
  "/doc-fold.js": ["doc-fold.js", "text/javascript; charset=utf-8"],
  "/plan.js": ["plan.js", "text/javascript; charset=utf-8"],
};
const ASSETS = join(import.meta.dir, "..", "assets", "board");
/** The 시트 editor's bundle (bun run build:sheets): sheets.js, sheets.css and the chunks sheets.js imports on demand. */
const SHEETS = join(ASSETS, "sheets");
const SHEET_FILE = /^\/sheets\/([\w-]+)\.(js|css)$/;
/**
 * The /app shell's bundle (bun run build:app): hashed files only, so each is served immutable, and manifest.json naming
 * the entry and stylesheets the shell page links.
 */
const APP = join(ASSETS, "app");
const APP_FILE = /^\/app\/((?:main|chunk|astryx)-[a-z0-9]+)\.(js|css)$/;
export type AppManifest = { js: string; css: string[] };
let appManifest: { at: number; m: AppManifest | null } | undefined;
const TYPES: Record<string, string> = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };
/** Third-party bundles kept as they are (assets/board/vendor/README.md): the 문서 tab's mermaid and OpenUI. */
const VENDOR = join(ASSETS, "vendor");
const MERMAID = "mermaid.min.js";
const OPENUI_JS = "openui-bundle.min.js";
const OPENUI_CSS = "openui-styles.css";
/** The bundles are megabytes and tailscale serve does not compress: each file is gzipped once and kept. */
const gzipped = new Map<string, Uint8Array<ArrayBuffer>>();
let version: string | null | undefined;
let mermaidVersion: string | null | undefined;
let openuiVersion: string | null | undefined;
/** The 아이디어 card's block editor (bun run build:ideas, Editor.js bundled from web/idea-editor.ts). */
const IDEA_EDITOR = "idea-editor.js";
let ideaVersion: string | null | undefined;

/** The URL of the idea editor bundle with a hash of it, so a new build is fetched; null when it is not built. */
export function ideaEditorSrc(): string | null {
  if (ideaVersion === undefined) {
    try {
      ideaVersion = Bun.hash(readFileSync(join(ASSETS, IDEA_EDITOR))).toString(36);
    } catch {
      ideaVersion = null;
    }
  }
  return ideaVersion === null ? null : `/${IDEA_EDITOR}?v=${ideaVersion}`;
}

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

/** The paths of the OpenUI bundle and stylesheet (a hash of both in `v`); null when either file is missing. */
export function openuiAssets(): { js: string; css: string; v: string } | null {
  if (openuiVersion === undefined) {
    try {
      const both = Buffer.concat([readFileSync(join(VENDOR, OPENUI_JS)), readFileSync(join(VENDOR, OPENUI_CSS))]);
      openuiVersion = Bun.hash(both).toString(36);
    } catch {
      openuiVersion = null;
    }
  }
  return openuiVersion === null ? null : { js: `/vendor/${OPENUI_JS}`, css: `/vendor/${OPENUI_CSS}`, v: openuiVersion };
}

/** The /app bundle's manifest, read again when build:app rewrote it; null when it is not built. */
export function appAssets(): AppManifest | null {
  const path = join(APP, "manifest.json");
  let at = 0;
  try {
    at = statSync(path).mtimeMs;
  } catch {
    return null;
  }
  if (appManifest?.at !== at) appManifest = { at, m: JSON.parse(readFileSync(path, "utf8")) as AppManifest };
  return appManifest.m;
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

/** The board's icons, its scripts, the 시트 editor's bundle and the vendor bundles, or null for any other path. */
export function staticResponse(path: string, req: Request): Response | null {
  const sheet = SHEET_FILE.exec(path);
  if (sheet) return bundleFile(join(SHEETS, `${sheet[1]}.${sheet[2]}`), TYPES[sheet[2]!]!, req);
  const app = APP_FILE.exec(path);
  if (app) return bundleFile(join(APP, `${app[1]}.${app[2]}`), TYPES[app[2]!]!, req);
  // The service worker is never cached, so a new one is picked up on the next visit (it caches nothing itself).
  if (path === "/sw.js")
    return new Response(Bun.file(join(ASSETS, "sw.js")), {
      headers: { "content-type": TYPES["js"]!, ...SECURITY_HEADERS },
    });
  if (path === `/${IDEA_EDITOR}`) return bundleFile(join(ASSETS, IDEA_EDITOR), TYPES["js"]!, req);
  if (path === `/vendor/${MERMAID}`) return bundleFile(join(VENDOR, MERMAID), TYPES["js"]!, req);
  if (path === `/vendor/${OPENUI_JS}`) return bundleFile(join(VENDOR, OPENUI_JS), TYPES["js"]!, req);
  if (path === `/vendor/${OPENUI_CSS}`) return bundleFile(join(VENDOR, OPENUI_CSS), TYPES["css"]!, req);
  const asset = STATIC[path];
  return asset
    ? new Response(Bun.file(join(ASSETS, asset[0])), {
        headers: { "content-type": asset[1], "x-content-type-options": "nosniff" },
      })
    : null;
}
