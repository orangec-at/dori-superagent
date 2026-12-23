import { expect, test } from "bun:test";
import { addDoc } from "../src/docs.ts";
import { readPins } from "../src/doc-pins.ts";
import { pinNote, pinNoteClass } from "../web/app/pin-note.ts";
import { NOW, post, start, tailnet } from "./board-setup.ts";

const MD = "2026-11-13-plan";
const HTML = "2026-11-13-deck";

function withDocs() {
  const board = start();
  addDoc(
    board.home,
    "# 계획\n\n본문 **굵게**",
    { title: "계획", name: "plan.md", id: MD, project: "dori", summary: "한 줄" },
    NOW,
  );
  addDoc(board.home, "<script>alert(1)</script><p>덱</p>", { title: "덱", name: "deck.html", id: HTML }, NOW);
  return board;
}

test("the /app reads answer only a writer, as /api/board does", async () => {
  const { url } = withDocs();
  for (const path of ["/api/v1/docs", `/api/v1/docs/${MD}`]) {
    expect((await fetch(`${url}${path}`)).status).toBe(403);
    expect((await fetch(`${url}${path}`, { headers: tailnet({ "tailscale-user-login": "" }) })).status).toBe(403);
    const ok = await fetch(`${url}${path}`, { headers: tailnet() });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
  }
});

test("the 문서 list carries only the fields a row shows", async () => {
  const { url } = withDocs();
  const res = (await (await fetch(`${url}/api/v1/docs`, { headers: tailnet() })).json()) as {
    list: Record<string, unknown>[];
    projects: string[];
  };
  expect(res.projects).toEqual(["dori"]);
  const keys = Object.fromEntries(res.list.map((d) => [d["id"], Object.keys(d).sort()]));
  expect(keys).toEqual({
    [MD]: ["date", "id", "kind", "project", "summary", "title"],
    [HTML]: ["date", "id", "kind", "title"],
  });
});

test("a markdown document is the 문서 tab's article; an HTML one only the address of its sandboxed frame", async () => {
  const { url } = withDocs();
  const md = (await (await fetch(`${url}/api/v1/docs/${MD}`, { headers: tailnet() })).json()) as Record<
    string,
    unknown
  >;
  expect(md["html"]).toContain("<strong>굵게</strong>");
  expect(md["scripts"]).toEqual([]);
  expect(md).not.toHaveProperty("body");
  const html = (await (await fetch(`${url}/api/v1/docs/${HTML}`, { headers: tailnet() })).json()) as Record<
    string,
    unknown
  >;
  expect(html["frame"]).toBe(`/docs/frame/${HTML}/`);
  expect(html["scripts"]).toEqual(["/doc-frame.js"]);
  expect(JSON.stringify(html)).not.toContain("alert");
});

test("POST /api/v1/docs/pin from an allowed device puts the document first; another device, a stale rev or token are refused", async () => {
  const { url, home } = withDocs();
  const list = async () =>
    (await (await fetch(`${url}/api/v1/docs`, { headers: tailnet() })).json()) as {
      list: { id: string; pinned?: boolean }[];
      rev: number;
      csrf: string;
    };
  const before = await list();
  expect(before.list.map((d) => d.id)).toEqual([MD, HTML]);
  const pin = (form: Record<string, string>, headers = tailnet()) =>
    post(url, "/api/v1/docs/pin", { csrf: before.csrf, id: HTML, on: "1", rev: "0", ...form }, headers);
  expect((await pin({}, tailnet({ "x-forwarded-for": "100.64.9.9" }))).status).toBe(403);
  expect((await pin({ csrf: "0".repeat(before.csrf.length) })).status).toBe(403);
  expect(readPins(home)).toEqual({ rev: 0, ids: [] });
  const ok = await pin({});
  expect(ok.status).toBe(200);
  expect(await ok.json()).toEqual({ rev: 1, ids: [HTML] });
  expect((await pin({ id: MD })).status).toBe(409);
  const after = await list();
  expect(after.list.map((d) => [d.id, d.pinned ?? false])).toEqual([
    [HTML, true],
    [MD, false],
  ]);
  expect(after.rev).toBe(1);
});

test("a refused pin says why, and over an open document its note sticks under the top bar however far it is scrolled", async () => {
  expect(new Set([409, 423, 0].map(pinNote)).size).toBe(3);
  expect(pinNoteClass(false, MD).split(" ")).toContain("stuck");
  for (const [beside, item] of [
    [true, MD],
    [true, null],
    [false, null],
  ] as const)
    expect(pinNoteClass(beside, item).split(" ")).not.toContain("stuck");
  const { url } = start();
  const html = await (await fetch(`${url}/app/log/docs/${MD}`)).text();
  const href = /<link rel="stylesheet" href="(\/app\/main-[a-z0-9]+\.css)">/.exec(html)?.[1];
  const css = await (await fetch(`${url}${href}`)).text();
  const rule = (selector: string) => css.split("}").find((r) => r.startsWith(`${selector}{`)) ?? "";
  expect(rule(".pinnote.stuck")).toMatch(/[{;]position:sticky(;|$)/);
  expect(rule(".pinnote.stuck")).toMatch(/[{;]top:0(;|$)/);
  // A phone scrolls the whole page under its sticky bar, so there the note stops at the bar's height.
  expect(rule(".phone .pinnote.stuck")).toMatch(/[{;]top:max\(56px,/);
});

test("an unknown document or /api/v1 path is 404, not another tab's data", async () => {
  const { url } = withDocs();
  for (const path of ["/api/v1/docs/2026-01-01-none", "/api/v1/docs/..%2Fboard", "/api/v1/board"])
    expect((await fetch(`${url}${path}`, { headers: tailnet() })).status).toBe(404);
});

test("/app and its deep links are the shell; its hashed files are served, any other /app file is not", async () => {
  const { url } = start();
  const page = await fetch(`${url}/app/log/docs/${MD}`);
  expect(page.status).toBe(200);
  const html = await page.text();
  const js = /<script type="module" src="(\/app\/main-[a-z0-9]+\.js)">/.exec(html)?.[1];
  expect(js).toBeDefined();
  expect((await fetch(`${url}${js}`)).status).toBe(200);
  expect((await fetch(`${url}/app/manifest.json`)).status).toBe(404);
  expect((await fetch(`${url}/app/main.js`)).status).toBe(404);
});
