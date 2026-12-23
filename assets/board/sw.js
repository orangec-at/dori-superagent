// The board's service worker: only what a phone needs to open the board as an installed app. It caches nothing: the
// board is a signed-in screen, so every page, answer and document goes to the network as it is. When the network is
// gone a page load gets one short "연결 없음" page made here, not an old copy of the board.
const OFFLINE = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>도리 보드 · 연결 없음</title></head>
<body style="font:16px system-ui,sans-serif;background:#101c3a;color:#f2f4f8;padding:24px">
<p><b>연결 없음</b></p><p>보드에 닿지 않아요. 연결되면 다시 열어 주세요.</p></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(
    fetch(e.request).catch(
      () =>
        new Response(OFFLINE, {
          status: 503,
          headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
        }),
    ),
  );
});
