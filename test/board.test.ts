import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { readAsk } from "../src/asks.ts";
import { serveBoard } from "../src/board.ts";
import { THEME_SCRIPT, THEME_SCRIPT_SRC, whenLight } from "../src/board-theme.ts";
import { Refusal } from "../src/refusal.ts";
import { CONFIG, HOST, NOW, post, start, tailnet, tokenOf } from "./board-setup.ts";

test("the first screen is the lead conversation: open asks inside it, escaped, above the composer", async () => {
  const { url } = start();
  const res = await fetch(`${url}/`, { headers: tailnet() });
  expect(res.headers.get("content-security-policy")).toContain("default-src 'none'; script-src 'self' 'sha256-");
  expect(res.headers.get("referrer-policy")).toBe("same-origin");
  const html = await res.text();
  expect(html.indexOf('class="ask"')).toBeLessThan(html.indexOf('action="/request"'));
  expect(html).toContain('<li class="rec"><b>A.</b> Umami &lt;b&gt;무료&lt;/b&gt; <em>추천</em></li>');
  expect(html).toContain('value="A">추천대로 (A)</button>');
  expect([...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0])).toEqual([
    "<script>",
    '<script src="/board.js" defer>',
  ]);
  expect(html).toContain('<a class="row on" href="/?c=lead">');
  expect(html).toContain('href="/?c=lead#ask-vg-analytics"');
  expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">');
  const anon = await (await fetch(`${url}/`)).text();
  expect(anon).toContain("<fieldset disabled>");
  expect(anon).not.toMatch(/name="csrf" value="[0-9a-f]+"/);
});

test("the theme button sits by the title and the saved choice is applied in the head, allowed by its CSP hash", async () => {
  const { url } = start();
  const res = await fetch(`${url}/`, { headers: tailnet() });
  const html = await res.text();
  const head = html.slice(0, html.indexOf("</head>"));
  expect(head).toContain(`<script>${THEME_SCRIPT}</script>`);
  expect(head.indexOf(THEME_SCRIPT)).toBeLessThan(head.indexOf("<style>"));
  expect(res.headers.get("content-security-policy")).toContain(`script-src 'self' ${THEME_SCRIPT_SRC};`);
  const digest = new Bun.CryptoHasher("sha256").update(THEME_SCRIPT).digest("base64");
  expect(THEME_SCRIPT_SRC).toBe(`'sha256-${digest}'`);
  expect(html).toMatch(
    /<header class="lh"><div class="lid"><b>.*?<\/b><a class="meta".*?<\/a><\/div><div class="lact">(<span class="rob"[^>]*>읽기 전용<\/span>)?<button class="thm" type="button"/,
  );
  expect(html).toContain(":root[data-theme=light]{color-scheme:light;--bg:#fbfbfa;");
  expect(html).toContain(":root[data-theme=dark]{color-scheme:dark}");
  expect(html).toContain(":root[data-theme=light] .of{--fl1:#e9e2d4;");
  expect(html).not.toContain("@media (prefers-color-scheme:light){.of");
});

test("whenLight scopes css to the system's light unless dark is pinned, or to light pinned", () => {
  expect(whenLight(" .x", "a:1")).toBe(
    "@media (prefers-color-scheme:light){:root:not([data-theme=dark]) .x{a:1}}:root[data-theme=light] .x{a:1}",
  );
});

test("a decision button sends the decide envelope to the lead and marks the card sent", async () => {
  const { url, sent, logs, home } = start();
  const csrf = await tokenOf(url);
  const res = await post(url, "/decide", { csrf, id: "vg-analytics", choice: "A" }, tailnet());
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/?sent=decide");
  expect(sent).toEqual(["[reply=board from=재일] decide vg-analytics A"]);
  expect(readAsk(home, "vg-analytics")?.sent).toEqual({ choice: "A", at: NOW });
  expect(await (await fetch(`${url}/?sent=decide`, { headers: tailnet() })).text()).toContain("보냄: A");
  expect(logs).toEqual([`BOARD_WRITE ${new Date(NOW).toISOString()} decide len=${sent[0]!.length} DELIVERED`]);
  expect((await post(url, "/decide", { csrf, id: "vg-analytics", choice: "Z" }, tailnet())).status).toBe(409);
  expect((await post(url, "/decide", { csrf, id: "nope-id", choice: "A" }, tailnet())).status).toBe(409);
  expect(sent).toHaveLength(1);
});

test("a request goes to the lead with the board as its reply address; text is capped and only lengths are logged", async () => {
  const { url, sent, logs, home } = start();
  writeFileSync(
    join(home, "agents.json"),
    JSON.stringify([{ name: "panbungi", host: "", profile: "p", role: "sales", description: "판붕이(x): y" }]),
  );
  const csrf = await tokenOf(url);
  const res = await post(url, "/request", { csrf, text: "  coupas 오늘 판매액 알려줘  " }, tailnet());
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/?c=lead&sent=request#end");
  expect(sent).toEqual(["[reply=board from=재일-board] coupas 오늘 판매액 알려줘"]);
  expect((await post(url, "/request", { csrf, text: "   " }, tailnet())).status).toBe(400);
  expect((await post(url, "/request", { csrf, text: "x".repeat(2001) }, tailnet())).status).toBe(413);
  expect((await post(url, "/request", { csrf, text: "y".repeat(9000) }, tailnet())).status).toBe(413);
  expect(sent).toHaveLength(1);
  expect(logs.join("\n")).not.toContain("coupas");
  await post(url, "/request", { csrf, c: "bot:panbungi", text: "오늘 건 다시" }, tailnet());
  await post(url, "/request", { csrf, c: "bot:nobody", text: "unknown row" }, tailnet());
  await post(url, "/request", { csrf, c: "x y", text: "bad context" }, tailnet());
  expect(sent.slice(1)).toEqual([
    "[reply=board from=재일-board] (bot:panbungi) 오늘 건 다시",
    "[reply=board from=재일-board] unknown row",
    "[reply=board from=재일-board] bad context",
  ]);
});

test("writes are refused without an allowed login, through 127.0.0.1, cross-origin or without the token", async () => {
  const { url, sent, logs } = start();
  const csrf = await tokenOf(url);
  const form = { csrf, text: "do it" };
  const cases: [string, Record<string, string>][] = [
    ["no login header", tailnet({ "tailscale-user-login": "" })],
    ["another login", tailnet({ "tailscale-user-login": "someone@example.com" })],
    ["straight to loopback", tailnet({ host: "127.0.0.1:7401", origin: "https://127.0.0.1:7401" })],
    ["localhost", tailnet({ host: "localhost:7401", origin: "https://localhost:7401" })],
    ["no origin", tailnet({ origin: "" })],
    ["other origin", tailnet({ origin: "https://evil.example" })],
    ["http origin", tailnet({ origin: `http://${HOST}` })],
    ["cross-site fetch", tailnet({ "sec-fetch-site": "cross-site" })],
  ];
  for (const [why, headers] of cases)
    expect([why, (await post(url, "/request", form, headers)).status]).toEqual([why, 403]);
  expect((await post(url, "/request", { ...form, csrf: "0".repeat(64) }, tailnet())).status).toBe(403);
  expect((await post(url, "/request", { text: "do it" }, tailnet())).status).toBe(403);
  const json = await fetch(`${url}/request`, {
    method: "POST",
    headers: { ...tailnet(), "content-type": "application/json" },
    body: JSON.stringify(form),
  });
  expect(json.status).toBe(415);
  expect(sent).toEqual([]);
  expect(logs.filter((l) => l.includes(" 403 ")).map((l) => l.split(" ").at(-1))).toEqual([
    "login",
    "login",
    "loopback",
    "loopback",
    "origin",
    "origin",
    "origin",
    "site",
    "csrf",
    "csrf",
  ]);
});

test("a lead that cannot be reached is not a 5xx: the board says it was not sent and the ask stays unanswered", async () => {
  const { url, home, logs } = start({
    toLead: async () => {
      throw new Refusal("no lead pane registered");
    },
  });
  const csrf = await tokenOf(url);
  const res = await post(url, "/decide", { csrf, id: "vg-analytics", choice: "B" }, tailnet());
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/?sent=failed");
  expect(readAsk(home, "vg-analytics")?.sent).toBeUndefined();
  expect(logs.at(-1)).toMatch(/^BOARD_FAILED \S+ decide len=\d+ no lead pane registered$/);
  const html = await (await fetch(`${url}/?sent=failed`, { headers: tailnet() })).text();
  expect(html).toContain('<p class="flash bad">도리도라에게 보내지 못했어요. 다시 보내 주세요.</p>');
});

test("the board serves the web app manifest and its icons, and only listens on loopback", async () => {
  const { url, store } = start();
  const manifest = (await (await fetch(`${url}/manifest.webmanifest`, { headers: tailnet() })).json()) as {
    short_name: string;
    display: string;
    theme_color: string;
    icons: { src: string }[];
  };
  expect([manifest.short_name, manifest.display, manifest.theme_color, manifest.icons.map((i) => i.src)]).toEqual([
    "도리 보드",
    "standalone",
    "#101c3a",
    ["/icon-192.png", "/icon-512.png"],
  ]);
  const docs = (await (await fetch(`${url}/docs.webmanifest`, { headers: tailnet() })).json()) as {
    short_name: string;
    start_url: string;
    icons: { src: string }[];
  };
  expect([docs.short_name, docs.start_url, docs.icons.map((i) => i.src)]).toEqual([
    "도리 문서",
    "/?tab=docs",
    ["/docs-icon-192.png", "/docs-icon-512.png"],
  ]);
  const head = (html: string) =>
    [...html.matchAll(/<link rel="(?:manifest|icon|apple-touch-icon)" href="([^"]+)"/g)].map((m) => m[1]);
  expect(head(await (await fetch(`${url}/?tab=docs`, { headers: tailnet() })).text())).toEqual([
    "/docs.webmanifest",
    "/docs-icon-180.png",
    "/docs-icon-32.png",
    "/docs-icon-192.png",
  ]);
  expect(head(await (await fetch(`${url}/`, { headers: tailnet() })).text())).toEqual([
    "/manifest.webmanifest",
    "/icon-180.png",
    "/icon-32.png",
    "/icon-16.png",
  ]);
  for (const icon of [
    "/icon-16.png",
    "/icon-32.png",
    "/icon-180.png",
    "/icon-192.png",
    "/icon-512.png",
    ...[32, 180, 192, 512].map((s) => `/docs-icon-${s}.png`),
  ]) {
    const res = await fetch(`${url}${icon}`, { headers: tailnet() });
    expect([icon, res.status, res.headers.get("content-type")]).toEqual([icon, 200, "image/png"]);
  }
  const sw = await fetch(`${url}/sw.js`, { headers: tailnet() });
  expect([sw.status, sw.headers.get("content-type"), sw.headers.get("cache-control")]).toEqual([
    200,
    "text/javascript; charset=utf-8",
    "no-store",
  ]);
  expect(await sw.text()).not.toContain("caches.");
  const page = await fetch(`${url}/`, { headers: tailnet() });
  expect(page.headers.get("content-security-policy")).toContain("worker-src 'self'");
  const html = await page.text();
  expect(html).toContain('<button class="ins" type="button" hidden>앱으로 설치</button>');
  expect(html).toContain('<p class="ins-ios" hidden>');
  // The server keeps both hidden so an installed board never flashes them; board.js shows the button everywhere else
  // and fills the note with the steps for the browser it runs in.
  const js = await (await fetch(`${url}/board.js`, { headers: tailnet() })).text();
  expect(js).toContain("installButton.hidden = false;");
  expect(js).not.toContain("if (ios) installButton.hidden = false;");
  expect(js).toContain("installNote.innerHTML = installSteps;");
  for (const step of [
    "'홈 화면에 추가'",
    "⋮ 메뉴 → '앱 설치'",
    "≡ 메뉴 → '현재 페이지 추가'",
    "'다른 브라우저(크롬)로 열기'",
  ])
    expect(js).toContain(step);
  expect((await fetch(`${url}/nope`, { headers: tailnet() })).status).toBe(404);
  expect((await fetch(`${url}/`, { method: "PUT", headers: tailnet() })).status).toBe(405);
  expect(() =>
    serveBoard(store, {
      host: "0.0.0.0",
      port: 0,
      now: () => NOW,
      config: CONFIG,
      toLead: async () => "DELIVERED",
    }),
  ).toThrow("loopback only");
});
