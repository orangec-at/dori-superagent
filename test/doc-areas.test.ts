import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { main } from "../src/cli.ts";
import { AREAS } from "../src/doc-areas.ts";
import { addDoc, readDoc } from "../src/docs.ts";
import { filedAs, filterDocs } from "../web/app/doc-filter.ts";
import { NOW, start, tailnet } from "./board-setup.ts";
import { setup } from "./harness-setup.ts";

const said: string[] = [];
const warned: string[] = [];
const log = spyOn(console, "log").mockImplementation((...a: unknown[]) => void said.push(a.join(" ")));
const error = spyOn(console, "error").mockImplementation((...a: unknown[]) => void warned.push(a.join(" ")));
afterEach(() => {
  said.length = 0;
  warned.length = 0;
});
afterAll(() => {
  log.mockRestore();
  error.mockRestore();
});

const A = "2026-11-13-a";
const B = "2026-11-13-b";

test("areas are kept beside the project, one or two of them; a new version without --area keeps the old ones", () => {
  const { d } = setup();
  const home = d.store.root;
  const add = (areas?: string[]): string =>
    addDoc(home, "x", { title: "t", name: "a.md", id: A, project: "personal", ...(areas ? { areas } : {}) }, NOW);
  add(["study", "x"]);
  expect(readFileSync(join(home, "docs", `${A}.md`), "utf8")).toContain('project: "personal"\narea: "study, x"\n');
  add();
  expect(readDoc(home, A)).toMatchObject({ project: "personal", areas: ["study", "x"] });
  add(["me"]);
  expect(readDoc(home, A)?.areas).toEqual(["me"]);
});

test("an unknown area, or a third, is refused with every area and its meaning, and nothing is written", () => {
  const { d } = setup();
  const home = d.store.root;
  const add = (areas: string[]) => () => addDoc(home, "x", { title: "t", name: "a.md", id: A, areas }, NOW);
  for (const { key, label, what } of AREAS) expect(add(["game"])).toThrow(`${key.padEnd(10)} ${label}: ${what}`);
  expect(add(["game"])).toThrow('unknown --area "game"');
  expect(add([""])).toThrow('unknown --area ""');
  expect(add(["work", "study", "x"])).toThrow("at most 2 areas");
  expect(readDoc(home, A)).toBeNull();
});

test("a new document without an area is taken while one still has none, and refused once every document has one", () => {
  const { d } = setup();
  const home = d.store.root;
  const add = (id: string, areas?: string[]): string =>
    addDoc(home, "x", { title: "t", name: "a.md", id, ...(areas ? { areas } : {}) }, NOW);
  add(A);
  add(B);
  add(A, ["work"]);
  add("2026-11-13-c");
  for (const id of [B, "2026-11-13-c"]) add(id, ["study"]);
  expect(() => add("2026-11-13-d")).toThrow("a new document needs an area");
  expect(readDoc(home, "2026-11-13-d")).toBeNull();
  add(A);
  expect(readDoc(home, A)?.areas).toEqual(["work"]);
});

test("dori doc add takes --area twice, says when a document has none, and doc list prints them", async () => {
  const { d } = setup();
  const file = join(d.store.root, "plan.md");
  writeFileSync(file, "# 계획\n");
  const add = ["doc", "add", file, "--title", "계획", "--id"];
  await main([...add, A], d);
  expect(warned[0]).toStartWith(`DOC_NO_AREA ${A}: `);
  await main([...add, A, "--area", "study", "--area", "x"], d);
  expect(warned).toHaveLength(1);
  said.length = 0;
  await main(["doc", "list"], d);
  expect(said[0]).toEndWith(" area=study,x 계획");
});

test("the 문서 list names the areas in chip order and each row's own; an unknown key or a third is left out", async () => {
  const s = start();
  addDoc(s.home, "x", { title: "t", name: "a.md", id: A, areas: ["yogaday"] }, NOW);
  writeFileSync(join(s.home, "docs", `${B}.md`), "---\ntitle: b\narea: gone, x, me, work\n---\nx");
  const got = (await (await fetch(`${s.url}/api/v1/docs`, { headers: tailnet() })).json()) as {
    list: { id: string; areas?: string[] }[];
    areas: unknown[];
  };
  expect(got.areas).toEqual(AREAS.map(({ key, label }) => ({ key, label })));
  expect(Object.fromEntries(got.list.map((x) => [x.id, x.areas]))).toEqual({ [A]: ["yogaday"], [B]: ["x", "me"] });
});

test("the kept area filters the list; one the board does not have, or a board with no areas, shows every document", () => {
  const areas = [
    { key: "work", label: "업무용" },
    { key: "x", label: "X와 글쓰기" },
    { key: "me", label: "나" },
  ];
  const [a, b, c] = [{ areas: ["x", "work"] }, { areas: ["x"] }, { project: "dori" }];
  const list = [a, b, c];
  expect(filterDocs(list, areas, null)).toEqual({ chips: true, area: null, shown: list });
  expect(filterDocs(list, areas, "work")).toEqual({ chips: true, area: "work", shown: [a] });
  expect(filterDocs(list, areas, "me")).toEqual({ chips: true, area: "me", shown: [] });
  expect(filterDocs(list, areas, "gone")).toEqual({ chips: true, area: null, shown: list });
  expect(filterDocs([c], areas, "work")).toEqual({ chips: false, area: null, shown: [c] });
  expect(filterDocs([], areas, "work")).toEqual({ chips: false, area: null, shown: [] });
  expect(list.map((d) => filedAs(areas, d))).toEqual(["업무용, X와 글쓰기", "X와 글쓰기", "dori"]);
});
