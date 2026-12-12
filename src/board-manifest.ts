/** GET /manifest.webmanifest: the board installed on a phone's home screen. */
export const MANIFEST = {
  name: "도리 보드",
  short_name: "도리 보드",
  start_url: "/",
  scope: "/",
  display: "standalone",
  orientation: "portrait",
  // the night navy of the pixel-building icon
  background_color: "#101c3a",
  theme_color: "#101c3a",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
  ],
};

/** GET /docs.webmanifest: the 문서 tab added to the home screen on its own, with the document icon. */
export const DOCS_MANIFEST = {
  ...MANIFEST,
  name: "도리 문서",
  short_name: "도리 문서",
  start_url: "/?tab=docs",
  background_color: "#111317",
  theme_color: "#111317",
  icons: [
    { src: "/docs-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" },
    { src: "/docs-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
  ],
};

export const MANIFESTS: Record<string, typeof MANIFEST> = {
  "/manifest.webmanifest": MANIFEST,
  "/docs.webmanifest": DOCS_MANIFEST,
};
