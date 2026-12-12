import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readIdeas, tagsOf } from "../src/board-ideas.ts";
import { NOW, post, start, tailnet, tokenOf } from "./board-setup.ts";

const page = async (url: string, q = ""): Promise<string> =>
  (await fetch(`${url}/?tab=ideas${q}`, { headers: tailnet() })).text();
const AT = new Date(NOW).toISOString();

async function jotted(s: ReturnType<typeof start>, text: string): Promise<{ id: string; csrf: string }> {
  const csrf = await tokenOf(s.url);
  const res = await post(s.url, "/ideas", { csrf, action: "add", text }, tailnet());
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/?tab=ideas");
  return { id: readIdeas(s.home)[0]?.id ?? "", csrf };
}

test("a quick memo lands in 씨앗 with its #words as tags, and the tag chips filter the columns", async () => {
  const s = start();
  expect(await page(s.url)).toContain("아직 아이디어가 없어요");
  const { id } = await jotted(s, "대기 화면에 오늘의 호흡 #글감 #드로우하타");
  await jotted(s, "보드에 조용한 시간 #보드");
  expect(readIdeas(s.home)[1]).toEqual({
    id,
    title: "대기 화면에 오늘의 호흡",
    note: "",
    tags: ["글감", "드로우하타"],
    col: "seed",
    at: AT,
    savedAt: AT,
  });
  const all = await page(s.url);
  expect(all).toContain('<a class="tab on" href="/?tab=ideas">아이디어</a>');
  expect(all).toContain('<div class="app pj ix">');
  expect(all).toContain("<h3>씨앗 <span>2</span></h3>");
  expect(all).toContain("<h3>쓸 준비 <span>0</span></h3>");
  const only = await page(s.url, `&p=${encodeURIComponent("보드")}`);
  expect(only).toContain("<h3>씨앗 <span>1</span></h3>");
  expect(only).toContain("보드에 조용한 시간");
  expect(only).not.toContain("대기 화면에 오늘의 호흡");
});

test("a card opens to its note, moves, refuses a stale edit with 409, and only from 쓸 준비 becomes a document", async () => {
  const s = start();
  const { id, csrf } = await jotted(s, "명상 타이머 글");
  const send = (form: Record<string, string>) => post(s.url, "/ideas", { csrf, id, ...form }, tailnet());
  const edit = await send({
    action: "edit",
    v: AT,
    title: "명상 타이머 <글>",
    note: "첫 줄\n둘째 줄",
    tags: "#글감 X",
  });
  expect(edit.status).toBe(303);
  expect(edit.headers.get("location")).toBe(`/?tab=ideas&d=${id}`);
  const open = await page(s.url, `&d=${id}`);
  expect(open).toContain(`<details class="ixd" id="i-${id}" open>`);
  expect(open).toContain("명상 타이머 &lt;글&gt;");
  expect(open).toContain("<p>첫 줄\n둘째 줄</p>");
  expect(open).not.toContain("보드 문서로 넘기기");
  expect((await send({ action: "edit", v: "2000-01-01T00:00:00.000Z", title: "덮어쓰기" })).status).toBe(409);
  expect((await send({ action: "todoc" })).status).toBe(409);
  expect((await send({ action: "move", col: "nowhere" })).status).toBe(400);
  expect((await send({ action: "move", col: "ready" })).status).toBe(303);
  expect(await page(s.url, `&d=${id}`)).toContain("보드 문서로 넘기기");
  const done = await send({ action: "todoc" });
  const doc = `2026-11-13-idea-${id}`;
  expect(done.headers.get("location")).toBe(`/?tab=docs&d=${doc}`);
  const text = readFileSync(join(s.home, "docs", `${doc}.md`), "utf8");
  expect(text).toContain('title: "명상 타이머 <글>"');
  expect(text).toContain("# 명상 타이머 <글>\n\n첫 줄\n둘째 줄\n\n#글감 #X\n");
  expect(readIdeas(s.home)[0]?.doc).toBe(doc);
  expect(await page(s.url, `&d=${id}`)).toContain("문서 다시 넘기기");
});

test("a card keeps only a 짭노션 address, opens it in a new tab, refuses a stale save with 409 and can clear it", async () => {
  const s = start();
  const { id, csrf } = await jotted(s, "긴 회고 글");
  const send = (form: Record<string, string>) =>
    post(s.url, "/ideas", { csrf, id, action: "affine", ...form }, tailnet());
  expect(await page(s.url, `&d=${id}`)).toContain("짭노션에서 페이지를 만들고");
  expect((await send({ v: AT, url: "https://evil.example/workspace/x" })).status).toBe(400);
  expect((await send({ v: AT, url: "https://fedora.tail7da0ac.ts.net:8452.evil.example/" })).status).toBe(400);
  expect((await send({ v: "2000-01-01T00:00:00.000Z", url: "" })).status).toBe(409);
  const url = "https://fedora.tail7da0ac.ts.net:8452/workspace/29a149d7-fc66-4b24-9978-c7c50a88af0c/Hk3xQ";
  const saved = await send({ v: AT, url });
  expect(saved.status).toBe(303);
  expect(saved.headers.get("location")).toBe(`/?tab=ideas&d=${id}`);
  expect(readIdeas(s.home)[0]?.affine).toBe(url);
  const open = await page(s.url, `&d=${id}`);
  expect(open).toContain(`<a class="ixa" href="${url}" target="_blank" rel="noopener noreferrer">`);
  expect(open).toContain(" · 짭노션</span>");
  const savedAt = readIdeas(s.home)[0]?.savedAt ?? "";
  expect((await send({ v: savedAt, url: "" })).status).toBe(303);
  expect(readIdeas(s.home)[0]).not.toHaveProperty("affine");
});

test("writes need the board's CSRF token, and a bad tag or an unknown card is refused", async () => {
  const s = start();
  expect((await post(s.url, "/ideas", { csrf: "x", action: "add", text: "a" }, tailnet())).status).toBe(403);
  const csrf = await tokenOf(s.url);
  expect((await post(s.url, "/ideas", { csrf, action: "add", text: "#태그만" }, tailnet())).status).toBe(400);
  expect((await post(s.url, "/ideas", { csrf, action: "add", text: "a #<b>" }, tailnet())).status).toBe(400);
  expect((await post(s.url, "/ideas", { csrf, action: "move", id: "00000000", col: "kept" }, tailnet())).status).toBe(
    404,
  );
  expect(readIdeas(s.home)).toEqual([]);
  expect(tagsOf("#a, b #a")).toEqual(["a", "b"]);
});
