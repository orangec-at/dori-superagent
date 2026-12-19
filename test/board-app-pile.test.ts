import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readIdeas } from "../src/board-ideas.ts";
import { readPlan } from "../src/board-plan.ts";
import { appHref } from "../web/app/nav.ts";
import { post, start, tailnet, tokenOf } from "./board-setup.ts";

const FIXTURE = readFileSync(join(import.meta.dir, "fixtures", "coupas-posts.json"), "utf8");
const CABLE = "2026-11-13-1230-cable-tidy";
const WRITING = "12170000";
const APP = "12170001";

function board() {
  const b = start();
  mkdirSync(join(b.home, "coupas-copy"), { recursive: true });
  writeFileSync(join(b.home, "coupas-copy", "posts.json"), FIXTURE.replaceAll("DORI_HOME", b.home));
  return b;
}

const json = async (url: string): Promise<Record<string, string>> =>
  (await (await fetch(url, { headers: tailnet() })).json()) as Record<string, string>;
const page = async (url: string): Promise<string> => (await fetch(url, { headers: tailnet() })).text();

test("/api/v1/backlog, /coupas and /plan answer a writer the old tabs' HTML; a reader is refused", async () => {
  const b = board();
  for (const t of ["backlog", "coupas", "plan"])
    expect((await fetch(`${b.url}/api/v1/${t}`, { headers: tailnet({ "tailscale-user-login": "" }) })).status).toBe(
      403,
    );
  expect(await page(`${b.url}/?tab=backlog`)).toContain((await json(`${b.url}/api/v1/backlog`))["list"]!);
  const coupas = await json(`${b.url}/api/v1/coupas`);
  const old = await page(`${b.url}/?tab=coupas`);
  expect(coupas["list"]).toContain(`id="cp-${CABLE}"`);
  expect(old).toContain(coupas["list"]!);
  expect(old).toContain(coupas["pane"]!);
  const plan = await json(`${b.url}/api/v1/plan?p=1&d=${APP}`);
  const oldPlan = await page(`${b.url}/?tab=plan&p=1&d=${APP}`);
  expect(plan["pane"]).toContain("<th>11/20 금</th>");
  expect(plan["pane"]).toContain('<div class="ple">');
  expect(oldPlan).toContain(plan["list"]!);
  expect(oldPlan).toContain(plan["pane"]!);
});

test("POST /api/v1/coupas answers {result} with the post's card and line; a refusal keeps its status; /coupas still 303", async () => {
  const b = board();
  const csrf = await tokenOf(b.url);
  const mark = (form: Record<string, string>, path = "/api/v1/coupas") =>
    post(b.url, path, { csrf, id: CABLE, ...form }, tailnet());
  const res = await mark({ action: "posted", url: "https://threads.net/p/1" });
  const j = (await res.json()) as Record<string, unknown>;
  expect(j).toMatchObject({ result: "sent", gone: false, held: false, note: "기록했어요.", bad: false });
  expect(j["card"]).toContain(`data-post="${CABLE}"`);
  expect(j["row"]).toContain('class="cpbr');
  const posted = () => JSON.parse(readFileSync(join(b.home, "coupas-copy", "posted.json"), "utf8"));
  expect(posted()[CABLE].url).toBe("https://threads.net/p/1");
  expect((await mark({ action: "posted", url: "ftp://x" })).status).toBe(400);
  expect((await mark({ action: "posted", id: "nope" })).status).toBe(404);
  expect((await mark({ action: "undo", csrf: "0".repeat(csrf.length) })).status).toBe(403);
  expect(posted()[CABLE]).toBeDefined();
  const old = await mark({ action: "undo" }, "/coupas");
  expect(old.status).toBe(303);
  expect(old.headers.get("location")).toBe(`/?tab=coupas&sent=coupas#cp-${CABLE}`);
  expect(posted()[CABLE]).toBeUndefined();
});

test("POST /api/v1/plan answers {result} for every action; a refusal keeps its status; /plan still 303", async () => {
  const b = board();
  const csrf = await tokenOf(b.url);
  const send = async (form: Record<string, string>, path = "/api/v1/plan") =>
    post(b.url, path, { csrf, w: "1", ...form }, tailnet());
  const ok = async (form: Record<string, string>) =>
    expect(await (await send(form)).json()).toMatchObject({ result: "sent" });
  await ok({ action: "cycle", id: WRITING, day: "2026-11-13" });
  expect(readPlan(b.home).cells[`${WRITING}:2026-11-13`]).toBe(1);
  await ok({ action: "move", id: APP, to: "0" });
  expect(readPlan(b.home).projects[0]!.id).toBe(APP);
  await ok({ action: "edit", id: APP, name: "앱", color: "#2563eb", end: "2026-11-20" });
  expect(readPlan(b.home).projects[0]).toMatchObject({ name: "앱", end: "2026-11-20" });
  await ok({ action: "add", name: "새 일", color: "#2563eb" });
  expect(readPlan(b.home).projects.at(-1)!.name).toBe("새 일");
  await ok({ action: "remove", id: APP });
  expect(readPlan(b.home).projects.some((p) => p.id === APP)).toBe(false);
  expect((await send({ action: "cycle", id: "nope", day: "2026-11-13" })).status).toBe(404);
  expect((await send({ action: "edit", id: WRITING, name: "", color: "#2563eb" })).status).toBe(400);
  expect((await send({ action: "jump", id: WRITING })).status).toBe(400);
  expect((await send({ action: "add", name: "x", color: "#2563eb", csrf: "0".repeat(csrf.length) })).status).toBe(403);
  const old = await send({ action: "cycle", id: WRITING, day: "2026-11-13" }, "/plan");
  expect(old.status).toBe(303);
  expect(old.headers.get("location")).toBe("/?tab=plan&p=1");
  expect(readPlan(b.home).cells[`${WRITING}:2026-11-13`]).toBe(2);
});

test("appHref sends the old 백로그, 쿠파스 and 계획 links here, keeping p, d and the hash", () => {
  expect(appHref("/?tab=backlog")).toBe("/app/pile/backlog");
  expect(appHref(`/?tab=coupas&sent=coupas#cp-${CABLE}`)).toBe(`/app/pile/coupas#cp-${CABLE}`);
  expect(appHref(`/?tab=plan&p=-1&d=${APP}`)).toBe(`/app/pile/plan?p=-1&d=${APP}`);
});

test("/api/v1/ideas and /sheets answer the old tabs' HTML; POST /api/v1/ideas answers {result}; /ideas still 303", async () => {
  const b = board();
  for (const t of ["ideas", "sheets"])
    expect((await fetch(`${b.url}/api/v1/${t}`, { headers: tailnet({ "tailscale-user-login": "" }) })).status).toBe(
      403,
    );
  const csrf = await tokenOf(b.url);
  const jot = (form: Record<string, string>, path = "/api/v1/ideas") => post(b.url, path, { csrf, ...form }, tailnet());
  expect(await (await jot({ action: "add", text: "보드 메모 #보드" })).json()).toEqual({ result: "sent" });
  expect((await jot({ action: "add", text: "#태그만" })).status).toBe(400);
  expect((await jot({ action: "move", id: "nope", col: "draft" })).status).toBe(404);
  expect((await jot({ action: "add", text: "x", csrf: "0".repeat(csrf.length) })).status).toBe(403);
  const id = readIdeas(b.home)[0]!.id;
  const old = await jot({ action: "move", id, col: "draft" }, "/ideas");
  expect(old.status).toBe(303);
  expect(old.headers.get("location")).toBe(`/?tab=ideas&d=${id}`);
  const ideas = await json(`${b.url}/api/v1/ideas?p=${encodeURIComponent("보드")}`);
  expect(ideas["pane"]).toContain(`href="/?tab=ideas&amp;p=%EB%B3%B4%EB%93%9C&amp;d=${id}"`);
  expect(ideas["pane"]).not.toContain("<dialog");
  const page0 = await page(`${b.url}/?tab=ideas&p=${encodeURIComponent("보드")}`);
  expect(page0).toContain(ideas["list"]!);
  expect(page0).toContain(ideas["pane"]!);
  const made = await post(b.url, "/sheets", { csrf, action: "new", name: "가계부" }, tailnet());
  expect(made.status).toBe(303);
  const sheets = await json(`${b.url}/api/v1/sheets`);
  expect(sheets["list"]).toContain("<b>가계부</b>");
  expect(await page(`${b.url}/?tab=sheets`)).toContain(sheets["list"]!);
});

test("appHref keeps an idea card's editor and every sheet on the old board", () => {
  expect(appHref("/?tab=ideas&p=%EB%B3%B4%EB%93%9C")).toBe("/app/pile/ideas?p=%EB%B3%B4%EB%93%9C");
  expect(appHref("/?tab=ideas&d=ab12cd34")).toBeNull();
  expect(appHref("/?tab=sheets&s=a")).toBeNull();
});
