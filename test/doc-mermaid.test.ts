import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { addDoc } from "../src/docs.ts";
import { NOW, start, tailnet } from "./board-setup.ts";

const VENDOR = join(import.meta.dir, "..", "assets", "board", "vendor", "mermaid.min.js");
const page = async (url: string, id: string): Promise<string> =>
  (await fetch(`${url}/?tab=docs&d=${id}`, { headers: tailnet() })).text();

test("a document with a mermaid block loads the board's own bundle, then doc-mermaid.js; one without loads neither", async () => {
  const { url, home } = start();
  addDoc(
    home,
    "## 흐름\n\n```mermaid\nflowchart LR\n  a --> b\n```\n",
    { title: "m", name: "m.md", id: "2026-12-03-m" },
    NOW,
  );
  addDoc(home, "## 글\n\n```ts\nconst a = 1;\n```\n", { title: "p", name: "p.md", id: "2026-12-03-p" }, NOW);
  const withIt = await page(url, "2026-12-03-m");
  expect(withIt).toContain('<pre class="mermaid">flowchart LR\n  a --&gt; b</pre>');
  const srcs = [...withIt.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  expect(srcs).toEqual([
    "/board.js",
    "/doc-fold.js",
    expect.stringMatching(/^\/vendor\/mermaid\.min\.js\?v=\w+$/),
    "/doc-mermaid.js",
  ]);
  expect(withIt).not.toMatch(/<script[^>]+src="(https?:)?\/\//);
  const without = await page(url, "2026-12-03-p");
  expect(without).not.toMatch(/mermaid\.min\.js|doc-mermaid\.js|<pre class="mermaid">/);
  expect([...without.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])).toEqual(["/board.js", "/doc-fold.js"]);
});

test("the board serves the mermaid bundle gzipped and cached, and doc-mermaid.js, as JavaScript", async () => {
  const { url, home } = start();
  addDoc(home, "```mermaid\ngraph TD\n  a --> b\n```\n", { title: "m", name: "m.md", id: "2026-12-03-m" }, NOW);
  const src = /<script src="(\/vendor\/[^"]+)"/.exec(await page(url, "2026-12-03-m"))![1]!;
  const gz = await fetch(`${url}${src}`, { headers: { ...tailnet(), "accept-encoding": "gzip" } });
  expect([gz.status, gz.headers.get("content-type"), gz.headers.get("x-content-type-options")]).toEqual([
    200,
    "text/javascript; charset=utf-8",
    "nosniff",
  ]);
  expect(gz.headers.get("cache-control")).toBe("max-age=31536000, immutable");
  expect(Buffer.from(await gz.arrayBuffer()).equals(readFileSync(VENDOR))).toBe(true);
  const init = await fetch(`${url}/doc-mermaid.js`, { headers: tailnet() });
  expect([init.status, init.headers.get("content-type")]).toEqual([200, "text/javascript; charset=utf-8"]);
  expect(await init.text()).toContain('securityLevel: "strict"');
  expect((await fetch(`${url}/vendor/other.js`, { headers: tailnet() })).status).toBe(404);
});
