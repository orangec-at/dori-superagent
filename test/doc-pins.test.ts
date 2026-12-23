import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pinnedFirst, readPins, setPin } from "../src/doc-pins.ts";
import { addDoc, listDocs } from "../src/docs.ts";

const NOW = Date.parse("2026-12-23T01:00:00Z");
const A = "2026-12-01-a";
const B = "2026-12-02-b";
const C = "2026-12-03-c";

const homes: string[] = [];
afterEach(() => {
  for (const h of homes.splice(0)) rmSync(h, { recursive: true, force: true });
});
function home(): string {
  const h = mkdtempSync(join(tmpdir(), "dori-pins-"));
  homes.push(h);
  for (const [i, id] of [A, B, C].entries()) addDoc(h, `# ${id}`, { title: id, name: `${id}.md`, id }, NOW + i);
  return h;
}

const ids = (h: string): string[] => pinnedFirst(listDocs(h), readPins(h)?.ids ?? []).map((d) => d.id);

test("pins are kept in pin order above the rest, and unpinning puts a document back in its place", () => {
  const h = home();
  expect(readPins(h)).toEqual({ rev: 0, ids: [] });
  expect(ids(h)).toEqual([C, B, A]);
  expect(setPin(h, A, true, 0)).toEqual({ rev: 1, ids: [A] });
  expect(setPin(h, C, true, 1)).toEqual({ rev: 2, ids: [A, C] });
  expect(setPin(h, A, true, 2)).toEqual({ rev: 3, ids: [A, C] });
  expect(ids(h)).toEqual([A, C, B]);
  expect(pinnedFirst(listDocs(h), readPins(h)?.ids ?? [])[0]).toMatchObject({ id: A, pinned: true });
  expect(setPin(h, A, false, 3)).toEqual({ rev: 4, ids: [C] });
  expect(ids(h)).toEqual([C, B, A]);
});

test("a new version of a pinned document keeps its pin; a deleted one drops out of the list, its pin kept for a re-add", () => {
  const h = home();
  setPin(h, A, true, 0);
  setPin(h, B, true, 1);
  addDoc(h, "# 새 판", { title: "새 판", name: "a.md", id: A }, NOW + 10);
  expect(ids(h)).toEqual([A, B, C]);
  rmSync(join(h, "docs", `${B}.md`));
  expect(ids(h)).toEqual([A, C]);
  expect(setPin(h, C, true, 2)).toEqual({ rev: 3, ids: [A, B, C] });
  expect(ids(h)).toEqual([A, C]);
  addDoc(h, "# 돌아옴", { title: "돌아옴", name: "b.md", id: B }, NOW + 20);
  expect(ids(h)).toEqual([A, B, C]);
});

test("a change against stale pins is 409 and an unknown document 404, the file unchanged", () => {
  const h = home();
  setPin(h, A, true, 0);
  expect(setPin(h, B, true, 0)).toMatchObject({ status: 409, code: "stale" });
  expect(setPin(h, "2026-12-09-none", true, 1)).toMatchObject({ status: 404, code: "missing" });
  expect(readPins(h)).toEqual({ rev: 1, ids: [A] });
});

test("an unreadable pins file is not taken for no pins: every change is refused and the file kept", () => {
  const h = home();
  const file = join(h, "docs", ".pins.json");
  for (const bad of ['{"rev":2,"ids":["2026-12-01-a"', '{"ids":[]}']) {
    writeFileSync(file, bad);
    expect(readPins(h)).toBeNull();
    for (const rev of [0, -1, 2]) expect(setPin(h, B, true, rev)).toMatchObject({ status: 423, code: "unreadable" });
    expect(readFileSync(file, "utf8")).toBe(bad);
  }
});
