import { expect, test } from "bun:test";
import { addDoc } from "../src/docs.ts";
import { NOW, start, tailnet } from "./board-setup.ts";

const ID = "2026-12-16-plan";

/** The page's version and scope, as board.js reads them, and what /api/version answers for that scope. */
async function seen(url: string, q: string): Promise<{ v: string; scope: string | null; polled: string }> {
  const html = await (await fetch(`${url}/?${q}`, { headers: tailnet() })).text();
  const scope = /name="board-scope" content="([^"]+)"/.exec(html)?.[1] ?? null;
  const api = `${url}/api/version${scope ? `?scope=${encodeURIComponent(scope)}` : ""}`;
  return {
    v: /name="board-version" content="([0-9a-f]+)"/.exec(html)?.[1] ?? "",
    scope,
    polled: ((await (await fetch(api)).json()) as { v: string }).v,
  };
}

test("a document's page is versioned by that document only: a board change leaves it, the same id again moves it", async () => {
  const b = start();
  addDoc(b.home, "# 첫 판\n", { title: "계획", name: "plan.md", id: ID }, NOW);
  const before = await seen(b.url, `tab=docs&d=${ID}`);
  const list = await seen(b.url, "tab=docs");
  const now = await seen(b.url, "tab=now");
  expect(before).toMatchObject({ scope: `doc:${ID}`, polled: before.v });
  expect(list).toMatchObject({ scope: "docs:", polled: list.v });
  expect(now.scope).toBeNull();

  const record = await seen(b.url, "tab=docs&c=lead");
  expect(record.scope).toBeNull();
  b.store.saveItem({
    id: "other",
    title: "다른 일",
    brief: "",
    cwd: "/tmp",
    priority: 5,
    status: "running",
    attempts: 0,
    createdAt: NOW,
    updatedAt: NOW,
    log: [],
  });
  expect(await seen(b.url, `tab=docs&d=${ID}`)).toEqual(before);
  expect(await seen(b.url, "tab=docs")).toEqual(list);
  expect((await seen(b.url, "tab=now")).v).not.toBe(now.v);
  expect((await seen(b.url, "tab=docs&c=lead")).v).not.toBe(record.v);

  addDoc(b.home, "# 둘째 판\n", { title: "계획", name: "plan.md", id: ID }, NOW + 60_000);
  const after = await seen(b.url, `tab=docs&d=${ID}`);
  expect(after.v).not.toBe(before.v);
  expect(after.polled).toBe(after.v);
});

test("a project's filtered list moves when another project's document brings a new project chip", async () => {
  const b = start();
  addDoc(b.home, "a", { title: "a", name: "a.md", id: "2026-12-16-a", project: "coupas" }, NOW);
  const before = await seen(b.url, "tab=docs&p=coupas");
  expect(before.scope).toBe("docs:coupas");
  addDoc(b.home, "b", { title: "b", name: "b.md", id: "2026-12-16-b", project: "dori" }, NOW);
  const after = await seen(b.url, "tab=docs&p=coupas");
  expect(after.v).not.toBe(before.v);
  expect(after.polled).toBe(after.v);
});
