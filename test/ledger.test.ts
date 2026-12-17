import { afterEach, expect, test } from "bun:test";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ledgerAdd, ledgerSet, readLedger } from "../src/ledger.ts";
import { ledgerView } from "../src/ledger-auto.ts";
import { Refusal } from "../src/refusal.ts";
import { NOW, start, tailnet } from "./board-setup.ts";

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});
const home = (): string => {
  const r = mkdtempSync(join(tmpdir(), "dori-ledger-"));
  roots.push(r);
  return r;
};
const iso = (minutes: number): string => new Date(NOW + minutes * 60_000).toISOString();

test("a line is added to its KST day's file, numbered within the day, and a stale --rev is refused", () => {
  const h = home();
  expect(ledgerAdd(h, iso(0), { said: "사무실   go", to: "lane → PR #131" })).toBe("1113-01");
  expect(ledgerAdd(h, iso(1), { said: "아이디어 못 적음" })).toBe("1113-02");
  expect(readFileSync(join(h, "ledger", "2026-11-13.jsonl"), "utf8").split("\n").length).toBe(3);
  expect(
    ledgerSet(h, "1113-01", iso(5), { status: "done", result: "병합", link: "https://github.com/o/r/pull/131" }, 1),
  ).toBe(2);
  expect(() => ledgerSet(h, "1113-01", iso(6), { result: "덮어쓰기" }, 1)).toThrow(Refusal);
  expect(() => ledgerSet(h, "1113-09", iso(6), { result: "x" })).toThrow(Refusal);
  expect(() => ledgerAdd(h, iso(7), { said: "가".repeat(81) })).toThrow(Refusal);
  expect(() => ledgerAdd(h, iso(7), { said: "x", lane: "../etc" })).toThrow(Refusal);
  const [second, first] = readLedger(h);
  expect(second?.id).toBe("1113-02");
  expect(first).toMatchObject({
    said: "사무실 go",
    status: "done",
    rev: 2,
    result: "병합",
    links: ["https://github.com/o/r/pull/131"],
    path: [
      { at: iso(0), status: "new", by: "lead" },
      { at: iso(5), status: "done", by: "lead" },
    ],
  });
});

test("a lane line follows its lane, a bot line its delegations, and a later hand set wins over an older record", () => {
  const h = home();
  ledgerAdd(h, iso(0), { said: "corpus 앱", lane: "jaeil-app" });
  ledgerAdd(h, iso(1), { said: "그림체", bot: "bido" });
  ledgerAdd(h, iso(2), { said: "hermes 업데이트", status: "working" });
  mkdirSync(join(h, "lanes"));
  writeFileSync(
    join(h, "lanes", "jaeil-app.json"),
    JSON.stringify({ status: "ready", lastActivityAt: NOW + 10 * 60_000 }),
  );
  const run = (at: string) =>
    appendFileSync(join(h, "delegate-runs.jsonl"), `${JSON.stringify({ at, agent: "bido", text: "x" })}\n`);
  const end = (at: string, outcome: string) =>
    appendFileSync(
      join(h, "delegations.jsonl"),
      `${JSON.stringify({ at, agent: "bido", outcome, endedAt: iso(30) })}\n`,
    );
  run(iso(-5));
  end(iso(-5), "ok");
  run(iso(3));
  run(iso(4));
  end(iso(3), "ok");
  const by = (id: string) => ledgerView(h).find((e) => e.id === id);
  expect(by("1113-01")?.status).toBe("waiting");
  expect(by("1113-02")).toMatchObject({
    status: "working",
    path: [{ status: "new" }, { status: "working", by: "bot", note: "bido 위임 2건" }],
  });
  expect(by("1113-03")?.status).toBe("working");
  end(iso(4), "failed");
  expect(by("1113-02")?.path.at(-1)).toMatchObject({ status: "done", by: "bot", note: "실패 1건" });
  ledgerSet(h, "1113-01", iso(5), { status: "dropped" });
  writeFileSync(
    join(h, "lanes", "jaeil-app.json"),
    JSON.stringify({ status: "working", lastActivityAt: NOW + 15 * 60_000 }),
  );
  expect(by("1113-01")?.status).toBe("dropped");
  ledgerSet(h, "1113-01", iso(20), { status: "working" });
  expect(by("1113-01")?.status).toBe("working");
  ledgerSet(h, "1113-01", iso(21), { status: "done" });
  expect(by("1113-01")?.status).toBe("done");
});

test("a bot line closed by hand or followed by a newer line for that bot ignores the bot's later delegations", () => {
  const h = home();
  ledgerAdd(h, iso(0), { said: "그림체", bot: "bido" });
  ledgerAdd(h, iso(1), { said: "아이콘", bot: "bido" });
  ledgerSet(h, "1113-01", iso(2), { status: "done" });
  appendFileSync(join(h, "delegate-runs.jsonl"), `${JSON.stringify({ at: iso(3), agent: "bido", text: "x" })}\n`);
  const by = (id: string) => ledgerView(h).find((e) => e.id === id);
  expect(by("1113-01")?.status).toBe("done");
  expect(by("1113-02")?.status).toBe("working");
  ledgerAdd(h, iso(4), { said: "새 일", bot: "bido" });
  appendFileSync(join(h, "delegate-runs.jsonl"), `${JSON.stringify({ at: iso(5), agent: "bido", text: "y" })}\n`);
  expect(by("1113-02")?.path.at(-1)?.note).toBe("bido 위임 1건");
});

test("a lane already ready when linked counts from the line, and a second writer of the same rev is dropped", () => {
  const h = home();
  mkdirSync(join(h, "lanes"));
  writeFileSync(join(h, "lanes", "old.json"), JSON.stringify({ status: "ready", lastActivityAt: NOW - 60_000 }));
  ledgerAdd(h, iso(0), { said: "이미 끝난 lane", lane: "old" });
  expect(ledgerView(h)[0]?.status).toBe("waiting");
  const file = join(h, "ledger", "2026-11-13.jsonl");
  appendFileSync(file, `${JSON.stringify({ id: "1113-01", rev: 1, at: iso(1), said: "같은 id 두 번째" })}\n`);
  appendFileSync(file, `${JSON.stringify({ id: "1113-01", rev: 3, at: iso(2), result: "rev 건너뜀" })}\n`);
  expect(readLedger(h)[0]).toMatchObject({ said: "이미 끝난 lane", rev: 1, result: "" });
  appendFileSync(
    file,
    `${JSON.stringify({ id: "1113-01", rev: 2, at: "x" })}\n${JSON.stringify({ id: "1113-01", rev: 2, at: iso(3), status: "<b>" })}\n`,
  );
  expect(readLedger(h)[0]?.rev).toBe(1);
  writeFileSync(join(h, "ledger", ".lock"), "");
  expect(() => ledgerAdd(h, iso(4), { said: "동시에" })).toThrow(Refusal);
});

test("the 장부 tab shows today's lines first with their status, the picked line's details and path, read only", async () => {
  const s = start();
  ledgerAdd(s.home, iso(-24 * 60), { said: "어제 일", status: "done" });
  ledgerAdd(s.home, iso(0), { said: "도리보드 <아이콘>", to: "디도 → lane", link: "https://github.com/o/r/pull/132" });
  const page = async (q: string) => (await fetch(`${s.url}/?tab=ledger${q}`, { headers: tailnet() })).text();
  const html = await page("");
  expect(html).toContain('<a class="tab on" href="/?tab=ledger">장부</a>');
  expect(html).toContain('<div class="app mk pj lg">');
  expect(html).toContain("오늘 11/13 (금)<span>1줄 · 열린 것 1</span>");
  expect(html).toContain('<details class="lgf"><summary class="lgh">11/12 (목)');
  expect(html).toContain("도리보드 &lt;아이콘&gt;");
  expect(html).toContain('<span class="lgs s-new">받음 1</span>');
  expect(html.indexOf("도리보드")).toBeLessThan(html.indexOf("어제 일"));
  expect(html).not.toContain('name="csrf"');
  const picked = await page("&d=1112-01");
  expect(picked).toContain('<section class="lgd" aria-label="고른 줄">');
  expect(picked).toContain('<a class="lgr on" href="/?tab=ledger&amp;d=1112-01">');
  expect(await page("&d=nope")).toContain('<section class="lgd auto"');
});
