import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readBody } from "../src/board-idea-body.ts";
import { readIdeas, tagsOf } from "../src/board-ideas.ts";
import { addDoc, readDoc } from "../src/docs.ts";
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

test("a quick memo lands in 보류함 with its #words as tags, and the tag chips filter the columns", async () => {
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
  expect(all).toContain('<div class="app mk pj ix">');
  expect(all).toContain("<h3>보류함 <span>2</span></h3>");
  expect(all).toContain("<h3>쓸 준비 <span>0</span></h3>");
  const only = await page(s.url, `&p=${encodeURIComponent("보드")}`);
  expect(only).toContain("<h3>보류함 <span>1</span></h3>");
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
  expect(open).toContain('<dialog class="ixe" open');
  expect(open).toContain('<b>명상 타이머 &lt;글&gt;</b><span class="ixw">D-7 · 11/20부터</span></a>');
  expect(open).toContain('"text":"첫 줄\\u003cbr>둘째 줄"');
  expect(await page(s.url)).not.toContain("<dialog");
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
  expect(text).toContain('area: "x"');
  // Filed elsewhere since: handing the card over again leaves it there.
  addDoc(s.home, text, { title: "타이머", name: "a.md", id: doc, areas: ["drawhatha"] }, NOW);
  expect((await send({ action: "todoc" })).status).toBe(303);
  expect(readDoc(s.home, doc)?.areas).toEqual(["drawhatha"]);
  expect(readIdeas(s.home)[0]?.doc).toBe(doc);
  expect(await page(s.url, `&d=${id}`)).toContain("문서 다시 넘기기");
});

test("the modal saves blocks by rev, refuses a stale or unknown block, keeps the note and shows an old 짭노션 link read-only", async () => {
  const s = start();
  const { id, csrf } = await jotted(s, "긴 회고 글");
  const url = "https://fedora.tail7da0ac.ts.net:8452/workspace/29a149d7/Hk3xQ";
  const file = join(s.home, "ideas", "board.json");
  const raw = JSON.parse(readFileSync(file, "utf8"));
  raw.cards[0] = { ...raw.cards[0], note: "옛 메모 <b>", affine: url };
  writeFileSync(file, JSON.stringify(raw));
  const open = await page(s.url, `&d=${id}`);
  expect(open).toContain('[{"type":"paragraph","data":{"text":"옛 메모 &lt;b&gt;"}}]');
  expect(open).toContain(`data-rev="0"`);
  expect(open).toContain(`예전 짭노션 링크: <a href="${url}" target="_blank" rel="noopener noreferrer">`);
  expect(open).not.toContain('name="url"');
  expect(open).toMatch(/<script type="module" src="\/idea-editor\.js\?v=\w+"><\/script>/);
  const blocks = [
    { type: "header", data: { text: "왜", level: 2 } },
    { type: "list", data: { style: "checklist", meta: {}, items: [] } },
  ];
  const send = (rev: string, b: unknown = blocks) =>
    post(s.url, "/ideas", { csrf, id, action: "body", rev, blocks: JSON.stringify(b) }, tailnet());
  const first = await send("0");
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual({ rev: 1, savedAt: AT });
  expect(readBody(s.home, id)?.blocks).toEqual(blocks);
  expect((await send("0")).status).toBe(409);
  expect((await send("1", [{ type: "image", data: {} }])).status).toBe(400);
  expect((await send("1", "x")).status).toBe(400);
  expect((await send("1")).status).toBe(200);
  const SID = "0f8e2a7c-1b3d-4e5f-9a6b-7c8d9e0f1a2b";
  const withSid = (rev: string, sid: string) =>
    post(s.url, "/ideas", { csrf, id, action: "body", rev, sid, blocks: JSON.stringify(blocks) }, tailnet());
  expect((await withSid("2", SID)).status).toBe(200);
  expect(await (await withSid("2", SID)).json()).toEqual({ rev: 4, savedAt: AT });
  expect((await withSid("3", "1f8e2a7c-1b3d-4e5f-9a6b-7c8d9e0f1a2b")).status).toBe(409);
  expect((await send("2")).status).toBe(409);
  expect((await send("4")).status).toBe(200);
  expect(await page(s.url, `&d=${id}`)).toContain(`data-rev="5"`);
  expect(readIdeas(s.home)[0]).toMatchObject({ note: "옛 메모 <b>", affine: url });
  expect((await post(s.url, "/ideas", { csrf, id, action: "affine", url: "" }, tailnet())).status).toBe(400);
  const edit = await post(s.url, "/ideas", { csrf, id, action: "edit", v: AT, title: "새 제목", tags: "" }, tailnet());
  expect(edit.status).toBe(303);
  expect(readIdeas(s.home)[0]).toMatchObject({ title: "새 제목", note: "옛 메모 <b>" });
  const dirty = [
    {
      type: "paragraph",
      data: {
        text: 'a<img src=x onerror=alert(1)><b style="x">굵게</b><a href="javascript:x">j</a><a href="https://e.x/" onclick="y">링크</a><h1 onclick=x>',
        extra: 1,
      },
    },
    { type: "list", data: { style: "checklist", items: [{ content: "할 일", meta: { checked: true }, items: [] }] } },
    { type: "code", data: { code: "<b>그대로</b>" } },
  ];
  expect((await send("5", dirty)).status).toBe(200);
  expect(readBody(s.home, id)?.blocks[0]).toEqual({
    type: "paragraph",
    data: {
      text: 'a&lt;img src=x onerror=alert(1)><b>굵게</b><a>j</a><a href="https://e.x/">링크</a>&lt;h1 onclick=x>',
    },
  });
  expect((await send("6", [{ type: "header", data: { text: "x", level: 1 } }])).status).toBe(400);
  expect((await send("6", [{ type: "paragraph", data: { text: "가".repeat(60_000) } }])).status).toBe(413);
  expect((await post(s.url, "/ideas", { csrf, id, action: "move", col: "ready" }, tailnet())).status).toBe(303);
  const done = await post(s.url, "/ideas", { csrf, id, action: "todoc" }, tailnet());
  const docId = new URL(done.headers.get("location") ?? "", s.url).searchParams.get("d");
  expect(readFileSync(join(s.home, "docs", `${docId}.md`), "utf8")).toContain(
    "# 새 제목\n\na<img src=x onerror=alert(1)>**굵게**j[링크](https://e.x/)<h1 onclick=x>\n\n- [x] 할 일\n\n```\n<b>그대로</b>\n```\n",
  );
  const bundle = await fetch(`${s.url}/idea-editor.js`);
  expect(bundle.headers.get("content-type")).toContain("text/javascript");
});

test("보류함 counts down 7 KST days, warns but allows an early take-out, and keeps its 끝 기준 and 날짜", async () => {
  const s = start();
  const { id, csrf } = await jotted(s, "산책 기록 앱");
  const old = await jotted(s, "태블릿 대시보드");
  const file = join(s.home, "ideas", "board.json");
  const raw = JSON.parse(readFileSync(file, "utf8"));
  raw.cards[0].at = new Date(NOW - 7 * 86_400_000).toISOString();
  writeFileSync(file, JSON.stringify(raw));
  const board = await page(s.url);
  expect(board).toContain('<b>산책 기록 앱</b><span class="ixw">D-7 · 11/20부터</span>');
  expect(board).toContain('<b>태블릿 대시보드</b><span class="ixw ok">꺼낼 수 있음</span>');
  const early = await page(s.url, `&d=${id}`);
  expect(early).toContain("아직 묵히는 중 · D-7");
  expect(early).toContain("그래도 꺼내기 → 다듬는 중");
  expect(await page(s.url, `&d=${old.id}`)).toContain("꺼내기 → 다듬는 중");
  const out = (form: Record<string, string>) =>
    post(s.url, "/ideas", { csrf, id, action: "move", col: "draft", ...form }, tailnet());
  expect((await out({ goal: "x", due: "2026-02-30" })).status).toBe(400);
  expect((await out({ goal: "시안 한 장을 재일 님이 봄", due: "2026-11-30" })).status).toBe(303);
  expect(readIdeas(s.home).find((c) => c.id === id)).toMatchObject({
    col: "draft",
    goal: "시안 한 장을 재일 님이 봄",
    due: "2026-11-30",
  });
  const after = await page(s.url);
  expect(after).toContain('<span class="ixg">끝: 시안 한 장을 재일 님이 봄 · 11/30</span>');
  expect(after).toContain("<h3>보류함 <span>1</span></h3>");
  expect((await out({ col: "ready", goal: "무시됨" })).status).toBe(303);
  expect(readIdeas(s.home).find((c) => c.id === id)).toMatchObject({ col: "ready", goal: "시안 한 장을 재일 님이 봄" });
  expect((await out({ col: "seed" })).status).toBe(303);
  expect((await out({ goal: "가".repeat(121) })).status).toBe(413);
  expect((await out({})).status).toBe(303);
  const again = readIdeas(s.home).find((c) => c.id === id);
  expect(again?.col).toBe("draft");
  expect(again).not.toHaveProperty("goal");
  expect(again).not.toHaveProperty("due");
  raw.cards[0].at = "어제";
  writeFileSync(file, JSON.stringify({ cards: [raw.cards[0], ...readIdeas(s.home)] }));
  expect(await page(s.url)).toContain("산책 기록 앱");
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
