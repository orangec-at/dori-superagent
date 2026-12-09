import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { addDoc } from "../src/docs.ts";
import { NOW, start, tailnet } from "./board-setup.ts";

const VENDOR = join(import.meta.dir, "..", "assets", "board", "vendor");
const BLOCK = '```openui\nroot = Card([t])\nt = TextContent("a </script><script>alert(1)</script>")\n```\n';
const get = (url: string, path: string, h: Record<string, string> = {}) =>
  fetch(`${url}${path}`, { headers: { ...tailnet(), ...h } });
const srcs = (page: string): (string | undefined)[] => [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);

test("a document with an ```openui block frames it and loads only doc-frame.js; one without loads no OpenUI at all", async () => {
  const { url, home } = start();
  addDoc(home, `## 표\n\n${BLOCK}`, { title: "o", name: "o.md", id: "2026-12-10-o" }, NOW);
  addDoc(home, "## 글\n\n```ts\nconst a = 1;\n```\n", { title: "p", name: "p.md", id: "2026-12-10-p" }, NOW);
  const withIt = await (await get(url, "/?tab=docs&d=2026-12-10-o")).text();
  expect(withIt).toContain('<iframe class="oui" sandbox="allow-scripts" src="/docs/oui/2026-12-10-o/0"');
  expect(withIt).not.toMatch(/openui-bundle|alert\(1\)/);
  expect(srcs(withIt)).toEqual(["/board.js", "/doc-fold.js", "/doc-frame.js"]);
  const without = await (await get(url, "/?tab=docs&d=2026-12-10-p")).text();
  expect(without).not.toMatch(/openui|doc-frame\.js|<iframe/);
  expect(srcs(without)).toEqual(["/board.js", "/doc-fold.js"]);
});

test("the block's frame: a no-network CSP for the board's bundle only, the source escaped as data and as fallback text", async () => {
  const { url, home } = start();
  addDoc(home, `# 제목\n\n${BLOCK}`, { title: "o", name: "o.md", id: "2026-12-10-o" }, NOW);
  addDoc(home, "<p>h</p>", { title: "h", name: "h.html", id: "2026-12-10-h" }, NOW);
  const res = await get(url, "/docs/oui/2026-12-10-o/0");
  expect([res.status, res.headers.get("content-type")]).toEqual([200, "text/html; charset=utf-8"]);
  const csp = (res.headers.get("content-security-policy") ?? "").split("; ");
  expect(csp).toEqual([
    "default-src 'none'",
    expect.stringMatching(
      /^script-src https?:\/\/[^/ ]+\/vendor\/openui-bundle\.min\.js https?:\/\/[^/ ]+\/doc-openui\.js$/,
    ),
    expect.stringMatching(/^style-src \S+\/vendor\/openui-styles\.css 'unsafe-inline'$/),
    "img-src data:",
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
    "sandbox allow-scripts",
  ]);
  expect(csp.join(" ")).not.toMatch(/unsafe-eval|allow-same-origin|\*/);
  const body = await res.text();
  const data = /<script type="application\/openui" id="oui-src">([\s\S]*?)<\/script>/.exec(body)![1]!;
  expect(data).not.toContain("<");
  expect(JSON.parse(data)).toBe('root = Card([t])\nt = TextContent("a </script><script>alert(1)</script>")');
  expect(body).toContain('<pre class="src">root = Card([t])\nt = TextContent(&quot;a &lt;/script&gt;');
  expect(body).toContain('<p class="err" hidden>그리지 못했어요 (OpenUI)</p>');
  expect(srcs(body)).toEqual([
    expect.stringMatching(/^\/vendor\/openui-bundle\.min\.js\?v=\w+$/),
    expect.stringMatching(/^\/doc-openui\.js\?v=\w+$/),
  ]);
  expect(body).toMatch(/<link rel="stylesheet" href="\/vendor\/openui-styles\.css\?v=\w+">/);
  for (const bad of ["2026-12-10-o/1", "2026-12-10-h/0", "2026-12-10-none/0", "../x/0", "2026-12-10-o/a"])
    expect((await get(url, `/docs/oui/${bad}`)).status).toBe(404);
});

test("the board serves the OpenUI bundle and stylesheet gzipped and cached, and doc-openui.js", async () => {
  const { url } = start();
  for (const [file, type] of [
    ["openui-bundle.min.js", "text/javascript; charset=utf-8"],
    ["openui-styles.css", "text/css; charset=utf-8"],
  ] as const) {
    const gz = await get(url, `/vendor/${file}?v=1`, { "accept-encoding": "gzip" });
    expect([gz.status, gz.headers.get("content-type"), gz.headers.get("cache-control")]).toEqual([
      200,
      type,
      "max-age=31536000, immutable",
    ]);
    expect(Buffer.from(await gz.arrayBuffer()).equals(readFileSync(join(VENDOR, file)))).toBe(true);
  }
  const init = await get(url, "/doc-openui.js");
  expect([init.status, init.headers.get("content-type")]).toEqual([200, "text/javascript; charset=utf-8"]);
  expect(await init.text()).toContain("doriDocHeight");
});
