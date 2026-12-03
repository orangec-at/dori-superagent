import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { delegate } from "../src/agents.ts";
import { causeLine, classifyFailure, DEFAULT_RESUME_MS, RETRY_DELAYS_MS } from "../src/failure.ts";
import type { Exec, ExecResult } from "../src/runtime/exec.ts";

const NOW = Date.parse("2026-12-03T05:00:00Z");

test("failures are sorted into transient, rate limit, needs fixing and unknown", () => {
  const kind = (s: string) => classifyFailure(s, NOW).kind;
  for (const s of [
    "Gateway disconnected",
    "ssh: connect to host ubuntu port 22: Connection refused",
    "read ECONNRESET",
    "HTTP/1.1 503 Service Unavailable",
    "error: 502 bad gateway",
    "Overloaded, try later",
  ])
    expect([s, kind(s)]).toEqual([s, "transient"]);
  for (const s of [
    "429 Too Many Requests",
    "HTTP/1.1 429",
    "rate-limited by provider",
    "Claude usage limit reached|1764750000",
  ])
    expect([s, kind(s)]).toEqual([s, "ratelimit"]);
  for (const s of [
    "401 Unauthorized",
    "request failed with status code 403",
    "OAuth token has expired",
    "ImportError: cannot import name 'x'",
    "ModuleNotFoundError: No module named 'hermes'",
    "zsh: command not found: hermes",
    "hermes: unknown option --foo",
    "No space left on device",
  ])
    expect([s, kind(s)]).toEqual([s, "fatal"]);
  for (const s of [
    "",
    "no profile",
    "wrote 500 lines",
    "wrote 401 lines, then the bot gave up",
    "see line 429 of the log",
    "context length limit reached",
    "monthly quota exceeded on billing account",
    "cat: notes.md: No such file or directory\nmade notes.md\nwrote draft\nchecked links\nsent summary\nexit 1",
  ])
    expect([s, kind(s)]).toEqual([s, "unknown"]);
});

test("a limit resumes at the reset it names, else an hour later; a time in the past or a week away is not trusted", () => {
  const at = (s: string) => classifyFailure(s, NOW).resumeAt! - NOW;
  expect(at("usage limit reached, resets 2026-12-03T07:30:00Z")).toBe(2.5 * 3_600_000);
  expect(at(`usage limit reached|${(NOW + 600_000) / 1000}`)).toBe(600_000);
  expect(at("rate limit: try again in 20 minutes")).toBe(20 * 60_000);
  expect(at("HTTP/1.1 429 Retry-After: 90")).toBe(90_000);
  expect(at("rate limit exceeded")).toBe(DEFAULT_RESUME_MS);
  expect(at("usage limit reached while editing, found in 2 files")).toBe(DEFAULT_RESUME_MS);
  expect(at("2026-12-03T05:00:01Z usage limit reached")).toBe(DEFAULT_RESUME_MS);
  expect(at("usage limit reached, resets 2026-12-01T00:00:00Z")).toBe(DEFAULT_RESUME_MS);
  expect(at("usage limit reached, resets 2027-01-01T00:00:00Z")).toBe(DEFAULT_RESUME_MS);
});

test("the cause line is the line that says what failed, cut short", () => {
  expect(causeLine("Traceback (most recent call last):\n  File x\nImportError: no foo\n")).toBe("ImportError: no foo");
  expect(causeLine("just\nthe last line")).toBe("the last line");
  expect(causeLine(`401 ${"x".repeat(300)}`)).toHaveLength(160);
});

function bots(results: ExecResult[]) {
  const dir = mkdtempSync(join(tmpdir(), "dori-failure-"));
  writeFileSync(join(dir, "agents.json"), JSON.stringify([{ name: "endo", host: "", profile: "endo" }]));
  let calls = 0;
  const exec: Exec = async () => results[Math.min(calls++, results.length - 1)]!;
  const waits: number[] = [];
  let clock = NOW;
  const opts = (timeoutMs = 3_600_000) => ({
    home: dir,
    timeoutMs,
    now: () => clock,
    wait: async (ms: number) => {
      waits.push(ms);
      clock += ms;
    },
  });
  const log = () =>
    readFileSync(join(dir, "delegations.jsonl"), "utf8")
      .trimEnd()
      .split("\n")
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  const advance = (ms: number) => {
    clock += ms;
  };
  return { exec, opts, waits, log, advance, calls: () => calls };
}

const fail = (stderr: string): ExecResult => ({ code: 1, stdout: "", stderr });

test("a transient failure is retried at most 3 times with growing pauses, then logged with its kind and attempts", async () => {
  const b = bots([fail("Gateway disconnected")]);
  const r = await delegate(b.exec, "endo", "x", b.opts());
  expect(r).toMatchObject({ outcome: "failed", kind: "transient", attempts: 4 });
  expect(b.waits).toEqual([...RETRY_DELAYS_MS]);
  expect(b.waits[0]! < b.waits[1]! && b.waits[1]! < b.waits[2]!).toBe(true);
  expect(b.log()).toEqual([expect.objectContaining({ outcome: "failed", kind: "transient", attempts: 4 })]);
});

test("a retry that succeeds ends ok; a retry is skipped when its pause would pass the timeout", async () => {
  const b = bots([fail("Connection reset by peer"), { code: 0, stdout: "done", stderr: "" }]);
  expect(await delegate(b.exec, "endo", "x", b.opts())).toEqual({
    outcome: "ok",
    code: 0,
    output: "done",
    attempts: 2,
  });
  expect(b.log()[0]).toMatchObject({ outcome: "ok", attempts: 2 });
  const short = bots([fail("Gateway disconnected")]);
  const r = await delegate(short.exec, "endo", "x", short.opts(45_000));
  expect([r.attempts, short.waits]).toEqual([2, [30_000]]);
});

test("only stderr is sorted; a retry that runs out of time keeps the failure before it; a failure logs its end", async () => {
  const said = bots([{ code: 1, stdout: "added rate limiting middleware", stderr: "" }]);
  expect((await delegate(said.exec, "endo", "x", said.opts())).kind).toBe("unknown");

  const b = bots([fail("Gateway disconnected")]);
  let calls = 0;
  const hangsAfterFirst: Exec = (cmd, argv, options) =>
    calls++ === 0
      ? b.exec(cmd, argv, options)
      : new Promise((resolve) => options?.onSpawn?.({ kill: () => resolve({ code: 143, stdout: "", stderr: "" }) }));
  const r = await delegate(hangsAfterFirst, "endo", "x", b.opts(30_020));
  expect(r).toMatchObject({ outcome: "failed", output: "Gateway disconnected", kind: "transient", attempts: 2 });

  const long = bots([fail(`${"progress line\n".repeat(400)}ImportError: no chat`)]);
  expect((await delegate(long.exec, "endo", "x", long.opts())).kind).toBe("fatal");
  expect(String(long.log()[0]!["output"]).endsWith("ImportError: no chat")).toBe(true);
});

test("a transient failure after the bot already answered something is not retried: the work may have started", async () => {
  const b = bots([{ code: 1, stdout: "committed draft 1\n", stderr: "Gateway disconnected" }]);
  const r = await delegate(b.exec, "endo", "x", b.opts());
  expect([r.kind, r.attempts, b.calls(), b.waits]).toEqual(["transient", undefined, 1, []]);
});

test("a rate limit and a failure that needs fixing are never retried; the limit's reset time is logged", async () => {
  const limited = bots([fail("usage limit reached, resets 2026-12-03T08:00:00Z")]);
  const r = await delegate(limited.exec, "endo", "x", limited.opts());
  expect(r).toMatchObject({ kind: "ratelimit", resumeAt: Date.parse("2026-12-03T08:00:00Z") });
  expect([limited.calls(), limited.waits]).toEqual([1, []]);
  expect(limited.log()[0]).toMatchObject({ kind: "ratelimit", resumeAt: "2026-12-03T08:00:00.000Z" });
  const broken = bots([fail("ImportError: cannot import name 'chat'")]);
  expect((await delegate(broken.exec, "endo", "x", broken.opts())).kind).toBe("fatal");
  expect([broken.calls(), broken.waits]).toEqual([1, []]);
});

test("a transient failure after minutes of silent work (chat -Q prints only the answer) is not retried", async () => {
  const b = bots([fail("Gateway disconnected")]);
  const slow: Exec = async (cmd, argv, options) => {
    b.advance(5 * 60_000);
    return b.exec(cmd, argv, options);
  };
  const r = await delegate(slow, "endo", "x", b.opts());
  expect([r.kind, r.attempts, b.calls(), b.waits]).toEqual(["transient", undefined, 1, []]);
});
