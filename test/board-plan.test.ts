import { expect, test } from "bun:test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readPlan } from "../src/board-plan.ts";
import { post, start, tailnet, tokenOf } from "./board-setup.ts";

const page = async (url: string, q = ""): Promise<string> =>
  (await fetch(`${url}/?tab=plan${q}`, { headers: tailnet() })).text();
const WRITING = "12170000";
const APP = "12170001";

test("an empty home shows the seven starting projects for the KST week from today, writing nothing", async () => {
  const s = start();
  const html = await page(s.url);
  expect(html).toContain('<a class="tab on" href="/?tab=plan">계획</a>');
  expect(html).toContain('<div class="app mk pj pl">');
  expect(html).toContain("<th>11/13 금</th>");
  expect(html).toContain("<th>11/19 목</th>");
  expect(html).toContain(`<tr class="top" data-id="${WRITING}">`);
  for (const [i, name] of ["글쓰기", "재일 앱", "쿠파스", "드로우하타", "요가원", "도리 시스템", "토스 게임"].entries())
    expect(html).toContain(`${i + 1}. ${name}</a>`);
  expect(html).toContain('<td class="n" style="color:#6b665c">하루 합계 /4</td><td class="t">0</td>');
  expect(html).not.toContain('class="b"');
  expect(await page(s.url, "&p=1")).toContain("<th>11/20 금</th>");
  expect(existsSync(join(s.home, "plan", "board.json"))).toBe(false);
});

test("a tap cycles a block 0 → 1 → 2 → 4 → 0, and a day over 4 is 넘침", async () => {
  const s = start();
  const csrf = await tokenOf(s.url);
  const tap = (id: string, day = "2026-11-13") =>
    post(s.url, "/plan", { csrf, action: "cycle", id, day, w: "1" }, tailnet());
  const seen: number[] = [];
  for (let i = 0; i < 4; i++) {
    const res = await tap(WRITING);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/?tab=plan&p=1");
    seen.push(readPlan(s.home).cells[`${WRITING}:2026-11-13`] ?? 0);
  }
  expect(seen).toEqual([1, 2, 4, 0]);
  for (let i = 0; i < 3; i++) await tap(WRITING);
  await tap(APP);
  const html = await page(s.url);
  expect(html).toContain('<div class="b" style="height:100%;background:#2563eb"></div>');
  expect(html).toContain('<div class="b" style="height:25%;background:#7c3aed"></div>');
  expect(html).toContain('<td class="t over">5<span class="ov"> 넘침</span></td>');
  expect((await tap(WRITING, "2026-02-30")).status).toBe(400);
  expect((await tap("deadbeef")).status).toBe(404);
});

test("a project gets a ◆ 끝 날짜, is reordered, added, renamed and removed with its blocks", async () => {
  const s = start();
  const csrf = await tokenOf(s.url);
  const send = (form: Record<string, string>) => post(s.url, "/plan", { csrf, ...form }, tailnet());
  const edit = { action: "edit", id: APP, name: "재일 앱", color: "#7c3aed" };
  expect((await send({ ...edit, end: "2026-11-15" })).status).toBe(303);
  expect(readPlan(s.home).projects[1]?.end).toBe("2026-11-15");
  expect(await page(s.url)).toContain('<i class="end">◆</i>');
  expect(await page(s.url, `&d=${APP}`)).toContain('<input name="end" type="date" value="2026-11-15">');
  expect((await send({ ...edit, end: "11/15" })).status).toBe(400);
  expect((await send({ ...edit, color: "#ff0000" })).status).toBe(400);
  await send({ ...edit, end: "" });
  expect(readPlan(s.home).projects[1]?.end).toBeUndefined();
  await send({ action: "move", id: APP, to: "0" });
  expect(
    readPlan(s.home)
      .projects.slice(0, 2)
      .map((p) => p.id),
  ).toEqual([APP, WRITING]);
  expect(await page(s.url)).toContain(`<tr class="top" data-id="${APP}">`);
  expect((await send({ action: "move", id: APP, to: "7" })).status).toBe(400);
  await send({ action: "add", name: "  새   일 ", color: "#2563eb" });
  expect(readPlan(s.home).projects.at(-1)?.name).toBe("새 일");
  await send({ action: "cycle", id: APP, day: "2026-11-13" });
  await send({ action: "remove", id: APP });
  const left = readPlan(s.home);
  expect(left.projects).toHaveLength(7);
  expect(left.cells).toEqual({});
  expect((await send({ action: "add", name: "", color: "#2563eb" })).status).toBe(400);
});

test("a broken file is the starting plan, a far week still renders, and too many or too long projects are refused", async () => {
  const s = start();
  mkdirSync(join(s.home, "plan"));
  writeFileSync(join(s.home, "plan", "board.json"), "{not json");
  expect(readPlan(s.home).projects).toHaveLength(7);
  const far = await fetch(`${s.url}/?tab=plan&p=99999999999`, { headers: tailnet() });
  expect(far.status).toBe(200);
  const csrf = await tokenOf(s.url);
  const add = (name: string) => post(s.url, "/plan", { csrf, action: "add", name, color: "#2563eb" }, tailnet());
  expect((await add("가".repeat(41))).status).toBe(413);
  for (let i = readPlan(s.home).projects.length; i < 30; i++) expect((await add(`p${i}`)).status).toBe(303);
  expect((await add("하나 더")).status).toBe(409);
});
