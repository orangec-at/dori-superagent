import { afterAll, expect, spyOn, test } from "bun:test";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { main } from "../src/cli.ts";
import { framed } from "../src/doc-frame.ts";
import { addDoc, listDocs, readDoc } from "../src/docs.ts";
import { NOW, start, tailnet } from "./board-setup.ts";
import { setup } from "./harness-setup.ts";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const PAGE = '<!doctype html><html><head><title>t</title></head><body><div class="tiles">카드</div></body></html>';
const said: string[] = [];
const log = spyOn(console, "log").mockImplementation((...a: unknown[]) => void said.push(a.join(" ")));
afterAll(() => log.mockRestore());

test("dori doc add takes an .html file: kept as docs/<id>.html with the same metadata, listed beside the markdown", async () => {
  const { d } = setup();
  const home = d.store.root;
  const file = join(home, "board-plan.html");
  writeFileSync(file, PAGE);
  writeFileSync(join(home, "a.png"), PNG);
  const add = ["doc", "add", file, "--title", "보드 계획", "--summary", "한 줄", "--project", "dori", "--image"];
  expect(await main([...add, join(home, "a.png"), "--id", "2026-12-08-plan"], d)).toBe(0);
  expect(said).toEqual(["DOC 2026-12-08-plan /?tab=docs&d=2026-12-08-plan"]);
  expect(readFileSync(join(home, "docs", "2026-12-08-plan.html"), "utf8")).toEndWith(`---\n${PAGE}`);
  expect(readDoc(home, "2026-12-08-plan")).toMatchObject({
    kind: "html",
    title: "보드 계획",
    summary: "한 줄",
    body: PAGE,
  });
  expect(readdirSync(join(home, "docs", "assets", "2026-12-08-plan"))).toEqual(["a.png"]);
  // A new version of either kind moves the old one, with its own extension and pictures, to .history.
  writeFileSync(join(home, "plan.md"), "# md 판\n");
  await main(["doc", "add", join(home, "plan.md"), "--title", "md 판", "--id", "2026-12-08-plan"], d);
  expect(readDoc(home, "2026-12-08-plan")?.kind).toBe("md");
  const kept = readdirSync(join(home, "docs", ".history", "2026-12-08-plan")).sort();
  expect(kept).toEqual([expect.stringMatching(/\.assets$/), expect.stringMatching(/\.html$/)]);
  expect(readdirSync(join(home, "docs")).filter((n) => /\.(md|html)$/.test(n))).toEqual(["2026-12-08-plan.md"]);
  addDoc(home, PAGE, { title: "h", name: "x.htm" }, NOW);
  const listed = listDocs(home).map((m) => [m.id, m.kind]);
  expect(listed).toHaveLength(2);
  expect(listed).toContainEqual(["2026-12-08-plan", "md"]);
  expect(listed).toContainEqual(["2026-11-13-x", "html"]);
});

test("an HTML document opens in a scripts-and-popups sandboxed frame; a markdown one is drawn as before", async () => {
  const { url, home } = start();
  addDoc(home, PAGE, { title: "카드 <판>", name: "p.html", id: "2026-12-08-h", summary: "요약" }, NOW);
  addDoc(home, "# 제목\n\n본문 **굵게**\n", { title: "m", name: "m.md", id: "2026-12-08-m" }, NOW);
  const page = await (await fetch(`${url}/?tab=docs&d=2026-12-08-h`, { headers: tailnet() })).text();
  const frames = [...page.matchAll(/<iframe [^>]*>/g)].map((m) => m[0]);
  expect(frames).toHaveLength(1);
  expect(frames[0]).toContain('sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"');
  expect(frames[0]).toContain('src="/docs/frame/2026-12-08-h/"');
  expect(page).toContain('<p class="dsum">요약</p>');
  expect(page).not.toMatch(/allow-same-origin|allow-top-navigation/);
  expect(page).not.toContain('class="tiles"');
  expect([...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])).toEqual([
    "/board.js",
    "/doc-fold.js",
    "/doc-frame.js",
  ]);
  expect(page).toContain('<article class="md hd">');
  expect(page).toContain(
    '<button class="mfold" type="button" aria-label="보드 메뉴 접기" aria-pressed="false">☰ 메뉴</button>',
  );
  expect(page).toContain(
    '<button class="dfold" type="button" aria-label="목록 접기" aria-pressed="false">« 목록</button>',
  );
  const md = await (await fetch(`${url}/?tab=docs&d=2026-12-08-m`, { headers: tailnet() })).text();
  expect(md).not.toMatch(/<iframe|doc-frame\.js/);
  expect(md).toContain("<p>본문 <strong>굵게</strong></p>");
  const board = await fetch(`${url}/?tab=docs`, { headers: tailnet() });
  expect(board.headers.get("content-security-policy")).toContain("frame-src 'self'");
  expect((await fetch(`${url}/doc-frame.js`, { headers: tailnet() })).status).toBe(200);
});

test("the header and <title> name the open tab, or the open document", async () => {
  const { url, home } = start();
  addDoc(home, "# m\n", { title: "계획 <판>", name: "m.md", id: "2026-12-08-m" }, NOW);
  const titles = async (q: string): Promise<string[]> => {
    const page = await (await fetch(`${url}/${q}`, { headers: tailnet() })).text();
    return [
      page.match(/<title>(.*?)<\/title>/)![1]!,
      page.match(/<header class="lh"><b>(.*?)<\/b>/)![1]!.replace(/<[^>]+>/g, ""),
    ];
  };
  expect(await titles("")).toEqual(["도리 보드 · 작업", "도리 보드 · 작업"]);
  expect(await titles("?tab=coupas")).toEqual(["도리 보드 · 쿠파스", "도리 보드 · 쿠파스"]);
  expect((await titles("?tab=docs"))[0]).toBe("도리 보드 · 문서");
  expect((await titles("?tab=docs&d=2026-12-08-m"))[0]).toBe("도리 보드 · 계획 &lt;판&gt;");
});

test("the frame answers the page under a no-network CSP with a scripts-and-popups sandbox, and only this document's pictures", async () => {
  const { url, home } = start();
  addDoc(
    home,
    PAGE,
    { title: "h", name: "h.html", id: "2026-12-08-h", pictures: [{ name: "a.png", bytes: PNG }] },
    NOW,
  );
  addDoc(home, "# m\n", { title: "m", name: "m.md", id: "2026-12-08-m" }, NOW);
  const res = await fetch(`${url}/docs/frame/2026-12-08-h/`, { headers: tailnet() });
  expect([res.status, res.headers.get("content-type")]).toEqual([200, "text/html; charset=utf-8"]);
  const csp = (res.headers.get("content-security-policy") ?? "").split("; ");
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox");
  expect(csp).toContain("script-src 'unsafe-inline'");
  expect(csp).toContain("style-src 'unsafe-inline' https://fonts.googleapis.com");
  expect(csp).toContain("font-src https://fonts.gstatic.com");
  const img = csp
    .find((c) => c.startsWith("img-src "))!
    .split(" ")
    .slice(1);
  expect(img[0]).toBe("data:");
  for (const src of img.slice(1)) expect(src).toMatch(/^https?:\/\/[^/]+\/docs\/frame\/2026-12-08-h\/assets\/$/);
  expect(csp.join(" ")).not.toMatch(/connect-src|allow-same-origin|allow-top-navigation|\*/);
  const body = await res.text();
  expect(body).toContain('<div class="tiles">카드</div>');
  expect(body).toContain('<base target="_blank"><title>t');
  // The stored document is the author's page as written.
  expect(readDoc(home, "2026-12-08-h")?.body).toBe(PAGE);
  expect(body).toContain("doriDocHeight");
  const pic = await fetch(`${url}/docs/frame/2026-12-08-h/assets/a.png`, { headers: tailnet() });
  expect([pic.status, pic.headers.get("content-type")]).toEqual([200, "image/png"]);
  for (const bad of ["2026-12-08-m/", "2026-12-08-none/", "../x/", "2026-12-08-h/assets/../h.html", "2026-12-08-h"])
    expect((await fetch(`${url}/docs/frame/${bad}`, { headers: tailnet() })).status).toBe(404);
});

test("the prelude goes first in the author's head, or a whole page is made around a fragment", () => {
  expect(framed(PAGE)).toMatch(
    /^<!doctype html><html><head><meta charset="utf-8">.*doriDocHeight.*<\/script><base target="_blank"><title>t/s,
  );
  expect(framed("<html lang=ko><body>x</body></html>")).toMatch(/^<html lang=ko><head><meta charset.*<\/head><body>x/s);
  expect(framed("<p>x</p>")).toMatch(/^<!doctype html><html><head>.*<\/head><body><p>x<\/p><\/body><\/html>$/s);
});

test("links open in a new tab through <base target=_blank>, unless the author set a base target of their own", () => {
  const bases = (page: string): string[] => [...framed(page).matchAll(/<base\s[^>]*>/gi)].map((m) => m[0]);
  for (const page of [PAGE, "<html><body>x</body></html>", '<a href="https://x.com/">x</a>'])
    expect(bases(page)).toEqual(['<base target="_blank">']);
  // An author's base without a target is kept and ours still decides where links open.
  expect(bases('<head><base href="https://a.example/"></head>')).toEqual([
    '<base target="_blank">',
    '<base href="https://a.example/">',
  ]);
  for (const own of ['<base target="_self">', "<BASE href=x TARGET=frame>"])
    expect(bases(`<html><head>${own}</head><body></body></html>`)).toEqual([own]);
});
