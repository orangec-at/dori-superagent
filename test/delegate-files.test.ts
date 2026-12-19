import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { procStart } from "../src/self-update-restart.ts";
import { DELEGATE_FILE_DAYS, pruneDelegateFiles } from "../src/delegate-files.ts";

const NOW = Date.parse("2026-12-14T00:00:00Z");
const DAY = 86_400_000;

function file(home: string, sub: string, name: string, ageMs: number): string {
  const path = join(home, sub, name);
  mkdirSync(join(home, sub), { recursive: true });
  writeFileSync(path, "x");
  const t = (NOW - ageMs) / 1000;
  utimesSync(path, t, t);
  return path;
}

test("files of a finished --detach run older than the limit go; newer ones, running ones and others stay", () => {
  const home = mkdtempSync(join(tmpdir(), "dori-prune-"));
  const oldAt = NOW - 10 * DAY;
  const old = [
    file(home, "delegate-texts", `dori-delegate-bido-${oldAt}.txt`, 10 * DAY),
    file(home, "delegate-logs", `dori-delegate-bido-${oldAt}.log`, 10 * DAY),
  ];
  const fresh = file(home, "delegate-logs", `dori-delegate-bido-${NOW - DAY}.log`, DAY);
  const other = file(home, "delegate-texts", "mine.txt", 30 * DAY);
  const runAt = NOW - 8 * DAY;
  const running = file(home, "delegate-logs", `dori-delegate-my-bot-${runAt}.log`, (DELEGATE_FILE_DAYS + 1) * DAY);
  writeFileSync(
    join(home, "delegate-runs.jsonl"),
    `${JSON.stringify({ at: new Date(runAt + 1000).toISOString(), agent: "my-bot", text: "t", until: new Date(NOW + DAY).toISOString(), pid: 9 })}\n`,
  );
  expect(pruneDelegateFiles(home, NOW).sort()).toEqual(old.sort());
  for (const p of old) expect(existsSync(p)).toBe(false);
  for (const p of [fresh, other, running]) expect(existsSync(p)).toBe(true);
});

test("no delegate folders is nothing to do", () => {
  expect(pruneDelegateFiles(mkdtempSync(join(tmpdir(), "dori-prune-")), NOW)).toEqual([]);
});

test("procStart reads this process's start time and none for a pid that is not there", () => {
  // macOS has no /proc, where procStart is documented to give undefined.
  if (process.platform === "linux") expect(procStart(process.pid)).toMatch(/^\d+$/);
  else expect(procStart(process.pid)).toBeUndefined();
  expect(procStart(2 ** 22 + 1)).toBeUndefined();
});
