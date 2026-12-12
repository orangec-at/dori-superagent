import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { delegate, delegateCommand, loadAgents } from "../src/agents.ts";
import { main } from "../src/cli.ts";
import { runDelegate } from "../src/cli-agents.ts";
import { parse } from "../src/cli-args.ts";
import type { Exec, ExecResult } from "../src/runtime/exec.ts";
import { setup } from "./harness-setup.ts";

const AGENTS = [
  { name: "endo", host: "", profile: "endo", role: "review", description: "code review" },
  { name: "hongbungi", host: "ubuntu", profile: "hongbungi", role: "marketing", description: "" },
];
const NOW = Date.parse("2026-11-10T08:00:00Z");

function home(agents: unknown = AGENTS): string {
  const dir = mkdtempSync(join(tmpdir(), "dori-agents-"));
  writeFileSync(join(dir, "agents.json"), JSON.stringify(agents));
  return dir;
}

function runner(result: ExecResult) {
  const calls: { cmd: string; argv: readonly string[] }[] = [];
  const exec: Exec = async (cmd, argv) => {
    calls.push({ cmd, argv });
    return result;
  };
  return { calls, exec };
}

const log = (dir: string) =>
  readFileSync(join(dir, "delegations.jsonl"), "utf8")
    .trimEnd()
    .split("\n")
    .map((l) => JSON.parse(l) as Record<string, unknown>);

test("agents.json is read and checked; a missing file means no agents", () => {
  expect(loadAgents(mkdtempSync(join(tmpdir(), "dori-none-")))).toEqual([]);
  expect(loadAgents(home())).toEqual(AGENTS);
  expect(() => loadAgents(home({}))).toThrow("must be an array");
  expect(() => loadAgents(home([{ name: "x", profile: "p", host: "-oProxyCommand=sh" }]))).toThrow("host must be");
  expect(() => loadAgents(home([{ name: "a b", profile: "p" }]))).toThrow("name must match");
});

test("a local agent runs hermes with the text as one argument; a remote one is one quoted ssh command", async () => {
  const text = "it's $HOME `id`; rm -rf /";
  const hermes = ["-p", "hongbungi", "chat", "-Q", "-q"];
  expect(delegateCommand(AGENTS[0]!, text)).toEqual({ cmd: "hermes", argv: ["-p", "endo", "chat", "-Q", "-q", text] });
  const remote = delegateCommand(AGENTS[1]!, text);
  expect(remote.cmd).toBe("ssh");
  expect(remote.argv[0]).toBe("ubuntu");
  // The remote shell must split the command back into exactly the local argv, quotes, $ and ; untouched.
  const proc = Bun.spawn(["sh", "-c", `printf '%s\\n' ${remote.argv[1]?.replace(/^'hermes' /, "")}`], {
    stdout: "pipe",
  });
  expect((await new Response(proc.stdout).text()).trimEnd().split("\n")).toEqual([...hermes, text]);
});

test("a delegation that succeeds returns the answer and logs time, agent, text, exit code and output", async () => {
  const dir = home();
  const { calls, exec } = runner({ code: 0, stdout: "found 3 sources", stderr: "" });
  const r = await delegate(exec, "endo", `review ${"x".repeat(300)}`, { home: dir, timeoutMs: 60_000, now: () => NOW });
  expect(r).toEqual({ outcome: "ok", code: 0, output: "found 3 sources" });
  expect(calls[0]?.cmd).toBe("hermes");
  expect(log(dir)).toEqual([
    {
      at: "2026-11-10T08:00:00.000Z",
      agent: "endo",
      text: `review ${"x".repeat(193)}`,
      outcome: "ok",
      code: 0,
      output: "found 3 sources",
      endedAt: "2026-11-10T08:00:00.000Z",
    },
  ]);
});

test("a delegation that fails keeps the exit code and the agent's reason; output is cut at 2000 characters", async () => {
  const dir = home();
  const failing = runner({ code: 255, stdout: "", stderr: `ssh: bad config ${"y".repeat(3000)}` });
  const r = await delegate(failing.exec, "hongbungi", "draft", { home: dir, timeoutMs: 60_000, now: () => NOW });
  expect(r.outcome).toBe("failed");
  expect(r.code).toBe(255);
  expect(r.kind).toBe("unknown");
  const [line] = log(dir);
  expect(line?.["code"]).toBe(255);
  expect(String(line?.["output"]).length).toBe(2000);
  const missing: Exec = async () => {
    throw new Error("ENOENT");
  };
  const r2 = await delegate(missing, "endo", "x", { home: dir, timeoutMs: 60_000, now: () => NOW });
  expect(r2).toEqual({ outcome: "failed", code: -1, output: "could not run hermes: Error: ENOENT", kind: "fatal" });
});

test("a delegation that outlives its timeout is killed and logged as a timeout with no exit code", async () => {
  const dir = home();
  let killed = false;
  const hangs: Exec = (_cmd, _argv, options) =>
    new Promise((resolve) => {
      options?.onSpawn?.({
        kill() {
          killed = true;
          resolve({ code: 143, stdout: "", stderr: "" });
        },
      });
    });
  const r = await delegate(hangs, "endo", "x", { home: dir, timeoutMs: 5, now: () => NOW });
  expect(r).toEqual({ outcome: "timeout", code: null, output: "no answer within 0.005s", kind: "transient" });
  expect(killed).toBe(true);
  expect(log(dir)[0]).toMatchObject({ outcome: "timeout", code: null });
});

test("dori agents lists them; dori delegate exits 0, 1 or 124 and refuses an unknown agent", async () => {
  const { d } = setup();
  const out: string[] = [];
  const [l, e, w] = [console.log, console.error, process.stdout.write];
  console.log = console.error = (...a: unknown[]) => void out.push(a.join(" "));
  process.stdout.write = ((s: string) => out.push(s) > 0) as typeof process.stdout.write;
  try {
    expect(await main(["agents"], d)).toBe(0);
    writeFileSync(join(d.store.root, "agents.json"), JSON.stringify(AGENTS));
    expect(await main(["agents"], d)).toBe(0);
    const ok = runner({ code: 0, stdout: "LGTM\n", stderr: "" });
    expect(await main(["delegate", "endo", "--text", "review #9"], { ...d, exec: ok.exec })).toBe(0);
    expect(ok.calls.flatMap((c) => c.argv).join("\n")).not.toContain("작업 확인");
    const bad = runner({ code: 2, stdout: "", stderr: "no profile" });
    expect(await main(["delegate", "endo", "--text", "x"], { ...d, exec: bad.exec })).toBe(1);
    const hangs: Exec = () => new Promise(() => {});
    expect(await main(["delegate", "endo", "--text", "x", "--timeout", "0.001"], { ...d, exec: hangs })).toBe(124);
    await expect(main(["delegate", "nobody", "--text", "x"], d)).rejects.toThrow("no agent nobody");
  } finally {
    [console.log, console.error, process.stdout.write] = [l, e, w];
  }
  expect(out).toEqual([
    `NO_AGENTS ${d.store.root}/agents.json`,
    "endo local endo review - code review",
    "hongbungi ubuntu hongbungi marketing",
    "LGTM\n",
    "DELEGATE_FAILED endo: no profile",
    "DELEGATE_TIMEOUT endo: no answer within 0.001s",
  ]);
  expect(log(d.store.root).map((x) => x["outcome"])).toEqual(["ok", "failed", "timeout"]);
});

test("dori agents avatars runs the picture sync; dori delegate --mission writes the tag to the log line", async () => {
  const { d } = setup();
  writeFileSync(join(d.store.root, "agents.json"), JSON.stringify(AGENTS));
  const out: string[] = [];
  const [l, w] = [console.log, process.stdout.write];
  console.log = (...a: unknown[]) => void out.push(a.join(" "));
  process.stdout.write = ((s: string) => out.push(s) > 0) as typeof process.stdout.write;
  const none = runner({ code: 1, stdout: "", stderr: "" });
  const ok = runner({ code: 0, stdout: "ok\n", stderr: "" });
  try {
    expect(await main(["agents", "avatars"], { ...d, exec: none.exec })).toBe(0);
    expect(await main(["delegate", "endo", "--text", "x", "--mission", "vg-launch"], { ...d, exec: ok.exec })).toBe(0);
  } finally {
    [console.log, process.stdout.write] = [l, w];
  }
  expect(out).toEqual(["NO_AVATAR endo", "NO_AVATAR hongbungi", "ok\n"]);
  expect(none.calls.map((c) => c.cmd)).toEqual(["sh", "sh", "ssh", "ssh"]);
  expect(log(d.store.root)).toEqual([expect.objectContaining({ agent: "endo", mission: "vg-launch" })]);
});

test("dori delegate --wait-idle goes at once when idle, waits out a running one, and exits 124 past --wait-timeout", async () => {
  const { d } = setup();
  const dir = d.store.root;
  writeFileSync(join(dir, "agents.json"), JSON.stringify(AGENTS));
  let clock = NOW;
  const iso = (t: number) => new Date(t).toISOString();
  // A run of endo started a minute ago with a 30-minute timeout, still going.
  const busy = { at: iso(NOW - 60_000), agent: "endo", text: "earlier", until: iso(NOW + 1_800_000) };
  const err: string[] = [];
  const [e, w] = [console.error, process.stdout.write];
  console.error = (...a: unknown[]) => void err.push(a.join(" "));
  process.stdout.write = (() => true) as typeof process.stdout.write;
  const ok = runner({ code: 0, stdout: "done\n", stderr: "" });
  const run = (argv: string[], wait: (ms: number) => Promise<void>) =>
    runDelegate({ ...d, exec: ok.exec, now: () => clock }, parse(["delegate", ...argv]), "endo", wait);
  const never = async () => {
    throw new Error("must not wait");
  };
  try {
    expect(await run(["endo", "--text", "idle", "--wait-idle"], never)).toBe(0);
    expect(ok.calls.length).toBe(1);

    writeFileSync(join(dir, "delegate-runs.jsonl"), `${JSON.stringify(busy)}\n`);
    writeFileSync(join(dir, "delegations.jsonl"), "");
    const waits: number[] = [];
    const endsAfterTwo = async (ms: number) => {
      waits.push(ms);
      clock += ms;
      if (waits.length === 2)
        writeFileSync(
          join(dir, "delegations.jsonl"),
          `${JSON.stringify({ at: busy.at, agent: "endo", outcome: "ok", endedAt: iso(clock) })}\n`,
        );
    };
    expect(await run(["endo", "--text", "next", "--wait-idle"], endsAfterTwo)).toBe(0);
    expect(waits).toEqual([10_000, 10_000]);
    expect(ok.calls.length).toBe(2);

    writeFileSync(join(dir, "delegate-runs.jsonl"), `${JSON.stringify({ ...busy, until: iso(clock + 3_600_000) })}\n`);
    writeFileSync(join(dir, "delegations.jsonl"), "");
    const tick = async (ms: number) => {
      clock += ms;
    };
    expect(await run(["endo", "--text", "late", "--wait-idle", "--wait-timeout", "25"], tick)).toBe(124);
    expect(ok.calls.length).toBe(2);
  } finally {
    [console.error, process.stdout.write] = [e, w];
  }
  expect(err).toEqual([
    `WAITING_IDLE endo: a delegation since ${busy.at} is running (earlier); up to 7200s`,
    `WAITING_IDLE endo: a delegation since ${busy.at} is running (earlier); up to 25s`,
    "DELEGATE_WAIT_TIMEOUT endo: still busy after 25s",
  ]);
});
