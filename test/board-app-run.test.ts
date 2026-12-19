import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Item } from "../src/store-types.ts";
import { appHref } from "../web/app/nav.ts";
import { NOW, post, start, tailnet, tokenOf } from "./board-setup.ts";

const item = (id: string, over: Partial<Item> = {}): Item => ({
  id,
  title: `${id} 할 일`,
  brief: "",
  cwd: "/home/b/workspace/coupas",
  priority: 5,
  status: "open",
  attempts: 0,
  createdAt: NOW,
  updatedAt: NOW,
  log: [],
  ...over,
});

/** A board whose coupas project has one open item with a decision to answer and one running item. */
function board() {
  const b = start();
  writeFileSync(join(b.home, "board.json"), JSON.stringify({ projects: { coupas: { words: ["coupas"] } } }));
  writeFileSync(join(b.home, "brief.md"), "# brief\n");
  b.store.saveItem(item("coupas-next", { decision: "A or B?", brief: join(b.home, "brief.md") }));
  b.store.saveItem(item("coupas-live", { status: "running" }));
  return b;
}

const json = async (url: string): Promise<Record<string, string>> =>
  (await (await fetch(url, { headers: tailnet() })).json()) as Record<string, string>;

test("/api/v1/mission, /agent, /pr and /proj answer a writer the old tabs' HTML", async () => {
  const b = board();
  const csrf = await tokenOf(b.url);
  for (const t of ["mission", "agent", "pr", "proj"])
    expect((await fetch(`${b.url}/api/v1/${t}`, { headers: tailnet({ "tailscale-user-login": "" }) })).status).toBe(
      403,
    );
  for (const t of ["mission", "agent", "pr"]) {
    const got = await json(`${b.url}/api/v1/${t}`);
    const page = await (await fetch(`${b.url}/?tab=${t}`, { headers: tailnet() })).text();
    expect(page).toContain(got["list"]!);
  }
  expect(await json(`${b.url}/api/v1/mission?m=nope`)).toMatchObject({ pane: "", side: "" });
  const proj = await json(`${b.url}/api/v1/proj?p=coupas`);
  expect(proj["list"]).toContain('href="/?tab=proj&amp;p=coupas#ptop"');
  expect(proj["pane"]).toContain('id="t-coupas-next"');
  expect(proj["pane"]).toContain(`name="csrf" value="${csrf}"`);
  const page = await (await fetch(`${b.url}/?tab=proj&p=coupas`, { headers: tailnet() })).text();
  expect(page).toContain(proj["pane"]!);
  expect((await json(`${b.url}/api/v1/thread/lead?f=mine`))["pane"]).toContain('href="/?f=mine"');
});

test("POST /api/v1/backlog answers {result} with the task's card; a refusal is 409; /backlog still answers 303", async () => {
  const b = board();
  const csrf = await tokenOf(b.url);
  const edit = (form: Record<string, string>, path = "/api/v1/backlog") =>
    post(b.url, path, { csrf, p: "coupas", id: "coupas-next", ...form }, tailnet());
  const pri = (await (await edit({ action: "priority", priority: "1" })).json()) as Record<string, unknown>;
  expect(pri).toMatchObject({ result: "sent", gone: false, held: false, bad: false, note: "백로그에 반영했어요." });
  expect(pri["card"]).toStartWith('<div class="tk mine" id="t-coupas-next">');
  expect(b.store.item("coupas-next")?.priority).toBe(1);
  const decided = (await (await edit({ action: "decide", text: "A" })).json()) as Record<string, unknown>;
  expect(decided).toMatchObject({ result: "sent", bad: false });
  expect(decided["card"]).not.toContain("결정 필요");
  expect(b.store.item("coupas-next")?.decision).toBeUndefined();
  const added = (await (await edit({ id: "", action: "add", title: "앱에서 추가" })).json()) as Record<string, unknown>;
  expect(added).toMatchObject({ result: "sent", card: null, gone: false, bad: false });
  expect(b.store.items().some((i) => i.title === "앱에서 추가")).toBe(true);
  expect((await edit({ id: "coupas-live", action: "priority", priority: "1" })).status).toBe(409);
  expect((await edit({ action: "drop" }, "/backlog")).status).toBe(303);
  expect(((await (await edit({ action: "drop" })).json()) as { result: string }).result).toBe("sent");
  expect((await edit({ csrf: "0".repeat(csrf.length), action: "drop" })).status).toBe(403);
});

test("appHref sends the old board's links to their tab here, keeping its keys and hash", () => {
  const cases: [string, string | null][] = [
    ["/", "/app/now/work"],
    ["/?f=all", "/app/now/work"],
    ["/?f=mine", "/app/now/work?f=mine"],
    ["/?c=lane%3Ax&f=mine#end", "/app/now/work?f=mine&c=lane%3Ax#end"],
    ["/?tab=pr&c=lane%3Ax", "/app/now/work?c=lane%3Ax"],
    ["/?tab=asks&proj=vg", "/app/now/asks?proj=vg"],
    ["/?m=mission%3Avg", "/app/run/mission?m=mission%3Avg"],
    ["/?tab=mission&m=mission%3Avg#mtop", "/app/run/mission?m=mission%3Avg#mtop"],
    ["/?tab=agent", "/app/run/agent"],
    ["/?tab=pr", "/app/run/pr"],
    ["/?tab=proj&p=coupas&k=all#ptop", "/app/run/proj?p=coupas#ptop"],
    ["/?tab=proj&p=coupas&k=mine#tasks", "/app/run/proj?p=coupas&k=mine#tasks"],
    ["/?tab=chan&d=fmv#end", "/app/run/chan?d=fmv#end"],
    ["/?tab=office", "/app/now/office"],
    ["/?tab=sheets&s=a", null],
    ["https://github.com/x/y", null],
    ["/docs/asset?x=1", null],
  ];
  for (const [href, want] of cases) expect([href, appHref(href)]).toEqual([href, want]);
});
