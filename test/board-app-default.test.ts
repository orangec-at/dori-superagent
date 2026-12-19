import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadBoardConfig } from "../src/board-config.ts";
import { CONFIG, post, start, tailnet } from "./board-setup.ts";

const ON = { ...CONFIG, appDefault: true };
const get = (url: string, path: string) => fetch(`${url}${path}`, { headers: tailnet(), redirect: "manual" });

test("with appDefault on, / answers a no-store 302 to the same tab on the /app, its query kept", async () => {
  const { url } = start({ config: ON });
  const cases: [string, string][] = [
    ["/", "/app/now/work"],
    ["/?tab=office&d=a1", "/app/now/office?d=a1"],
    ["/?c=lane-x&f=all", "/app/now/work?c=lane-x"],
    ["/?tab=docs&d=2026-12-19-board-app-structure&p=dori", "/app/log/docs/2026-12-19-board-app-structure?p=dori"],
    ["/?tab=vault&q=memo&f=inbox", "/app/log/vault?q=memo&f=inbox"],
    ["/?tab=machines", "/app/run/machines"],
    ["/?tab=sheets", "/app/pile/sheets"],
    ["/?tab=nope", "/app/now/work"],
    ["/?tab=docs&d=", "/app/log/docs"],
  ];
  for (const [from, to] of cases) {
    const res = await get(url, from);
    expect([from, res.status, res.headers.get("location")]).toEqual([from, 302, to]);
    expect(res.headers.get("cache-control")).toBe("no-store");
  }
  const head = await fetch(`${url}/?tab=machines`, { method: "HEAD", headers: tailnet(), redirect: "manual" });
  expect([head.status, head.headers.get("location")]).toEqual([302, "/app/run/machines"]);
});

test("with appDefault on, the old screen still opens: legacy=1, /legacy, and the editors not moved yet", async () => {
  const { url } = start({ config: ON });
  for (const path of ["/?legacy=1", "/?tab=docs&legacy=1", "/?tab=ideas&d=i1", "/?tab=sheets&s=s1", "/?sent=decide"]) {
    const res = await get(url, path);
    expect([path, res.status]).toEqual([path, 200]);
    expect(res.headers.get("content-type")).toContain("text/html");
  }
  const legacy = await get(url, "/legacy");
  expect([legacy.status, legacy.headers.get("location")]).toEqual([302, "/?legacy=1"]);
});

test("with appDefault on, writes and JSON reads are not redirected", async () => {
  const { url, sent } = start({ config: ON });
  const token = /name="csrf" value="([0-9a-f]+)"/.exec(await (await get(url, "/?legacy=1")).text())?.[1] ?? "";
  const res = await post(url, "/request", { csrf: token, text: "안녕" }, tailnet());
  expect(res.status).toBe(303);
  expect(sent).toHaveLength(1);
  expect((await get(url, "/api/board")).status).toBe(200);
  expect((await get(url, "/api/v1/docs")).status).toBe(200);
});

test("with appDefault on, an old form's failed send still lands on the old screen with its notice", async () => {
  const { url } = start({
    config: ON,
    toLead: async () => {
      throw new Error("down");
    },
  });
  const token = /name="csrf" value="([0-9a-f]+)"/.exec(await (await get(url, "/?legacy=1")).text())?.[1] ?? "";
  const res = await post(url, "/request", { csrf: token, text: "안녕" }, tailnet());
  expect(res.status).toBe(303);
  const back = await get(url, res.headers.get("location") ?? "");
  expect(back.status).toBe(200);
  expect(await back.text()).toContain("보내지 못했어요");
});

test("with appDefault off, / is the old screen as before", async () => {
  const { url } = start();
  for (const path of ["/", "/?tab=docs"]) expect((await get(url, path)).status).toBe(200);
});

test("board.json turns appDefault on only with true", () => {
  const { home } = start();
  for (const [v, want] of [
    [true, true],
    ["true", false],
    [1, false],
  ] as const) {
    writeFileSync(join(home, "board.json"), JSON.stringify({ appDefault: v }));
    expect(loadBoardConfig(home).appDefault).toBe(want);
  }
});
