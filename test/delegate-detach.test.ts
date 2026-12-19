import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DELEGATE_EXIT, delegate } from "../src/agents.ts";
import { runningDelegations } from "../src/running-delegations.ts";
import { runDelegate } from "../src/cli-agents.ts";
import { parse } from "../src/cli-args.ts";
import type { Exec, ExecResult } from "../src/runtime/exec.ts";
import { setup } from "./harness-setup.ts";

const AGENTS = [{ name: "endo", host: "", profile: "endo", role: "review", description: "code review" }];
const NOW = Date.parse("2026-12-14T00:32:04Z");

function home(agents: unknown = AGENTS): string {
  const dir = mkdtempSync(join(tmpdir(), "dori-detach-"));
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

const BIDO = [...AGENTS, { name: "bido", host: "", profile: "bido", role: "video", description: "" }];

async function detached(
  env: Record<string, string>,
  argv: string[],
  result: ExecResult = { code: 0, stdout: "", stderr: "" },
) {
  const { d } = setup();
  writeFileSync(join(d.store.root, "agents.json"), JSON.stringify(BIDO));
  const rec = runner(result);
  const out: string[] = [];
  const [l, e] = [console.log, console.error];
  console.log = console.error = (...a: unknown[]) => void out.push(a.join(" "));
  try {
    const run = { ...d, exec: rec.exec, now: () => NOW };
    const code = await runDelegate(run, parse(["delegate", "bido", "--detach", ...argv]), "bido", undefined, env);
    return { d, rec, out, code, argv: rec.calls[0]?.argv ?? [] };
  } finally {
    [console.log, console.error] = [l, e];
  }
}

test("dori delegate --detach starts the run as a systemd user service and returns at once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dori-text-"));
  const file = join(dir, "t.txt");
  writeFileSync(file, "15편 영상 기획안을 써라");
  const { d, rec, out, code, argv } = await detached({ PATH: "/usr/bin" }, ["--text-file", file, "--timeout", "60"]);
  const unit = `dori-delegate-bido-${NOW}`;
  const logFile = join(d.store.root, "delegate-logs", `${unit}.log`);
  expect(code).toBe(0);
  expect(rec.calls.map((c) => c.cmd)).toEqual(["systemd-run"]);
  expect(argv.slice(0, 4)).toEqual(["--user", "--collect", "--unit", unit]);
  expect(argv).toContain(`StandardOutput=append:${logFile}`);
  expect(argv).toContain(`StandardError=append:${logFile}`);
  expect(argv).not.toContain("--scope");
  const inner = argv.slice(argv.indexOf("--") + 1).join(" ");
  expect(inner).toContain(`delegate bido --text-file ${file} --timeout 60`);
  expect(inner).not.toContain("--detach");
  expect(argv.join(" ")).not.toContain("영상 기획안");
  expect(out).toEqual([`DELEGATE_DETACHED bido unit=${unit} log=${logFile}`]);
  expect(existsSync(join(d.store.root, "delegate-runs.jsonl"))).toBe(false);
});

test("dori delegate --detach passes PATH and DORI_HOME but no secret-looking variables", async () => {
  const env = { PATH: "/home/u/.bun/bin:/usr/bin", DORI_HOME: "/elsewhere", FOO_TOKEN: "x" };
  const { d, argv } = await detached(env, ["--text", "비밀 아닌 지시"]);
  const setenv = argv.flatMap((a, i) => (argv[i - 1] === "--setenv" ? [a] : []));
  expect(setenv).toEqual(["PATH=/home/u/.bun/bin:/usr/bin", `DORI_HOME=${d.store.root}`, "DORI_DELEGATE_DETACHED=1"]);
  expect(argv.join(" ")).not.toContain("FOO_TOKEN");
  // --text goes to a file under DORI_HOME, never onto the unit's command line.
  const file = argv[argv.indexOf("--text-file") + 1]!;
  expect(readFileSync(file, "utf8")).toBe("비밀 아닌 지시");
  expect(argv.join(" ")).not.toContain("비밀 아닌 지시");
});

test("a delegation stopped by SIGTERM writes a killed end line", async () => {
  const dir = home();
  let kills = 0;
  let signal = (): void => {};
  const hangs: Exec = (_cmd, _argv, options) =>
    new Promise((resolve) => {
      options?.onSpawn?.({
        kill() {
          kills++;
          resolve({ code: 143, stdout: "", stderr: "" });
        },
      });
      signal();
    });
  let listening = false;
  const signals = (stop: () => void) => {
    signal = stop;
    listening = true;
    return () => {
      listening = false;
    };
  };
  const r = await delegate(hangs, "endo", "x", { home: dir, timeoutMs: 60_000, now: () => NOW, signals });
  expect(r.outcome).toBe("killed");
  expect(DELEGATE_EXIT[r.outcome]).toBe(143);
  expect(kills).toBe(1);
  expect(listening).toBe(false);
  expect(log(dir)).toEqual([
    expect.objectContaining({
      at: new Date(NOW).toISOString(),
      agent: "endo",
      outcome: "killed",
      endedAt: expect.any(String),
    }),
  ]);
  expect(runningDelegations(dir)).toEqual([]);
});

test("the start line carries the pid and the log gets DELEGATE_STARTED first", async () => {
  const dir = home(BIDO);
  const said: string[] = [];
  const ok = runner({ code: 0, stdout: "done\n", stderr: "" });
  const r = await delegate(ok.exec, "bido", "x", {
    home: dir,
    timeoutMs: 60_000,
    now: () => NOW,
    pid: 4242,
    say: (l) => said.push(l),
  });
  expect(r.outcome).toBe("ok");
  expect(JSON.parse(readFileSync(join(dir, "delegate-runs.jsonl"), "utf8"))).toMatchObject({
    agent: "bido",
    pid: 4242,
  });
  expect(said).toEqual(["DELEGATE_STARTED bido pid=4242"]);
});

test("dori delegate --detach makes a relative --text-file absolute and refuses what would only fail inside the unit", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dori-rel-"));
  writeFileSync(join(dir, "brief.txt"), "지시");
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    const { argv } = await detached({ PATH: "/usr/bin" }, ["--text-file", "brief.txt"]);
    expect(argv[argv.indexOf("--text-file") + 1]).toBe(join(realpathSync(dir), "brief.txt"));
  } finally {
    process.chdir(cwd);
  }
  await expect(detached({}, ["--text", "x", "--mission", "a b"])).rejects.toThrow("--mission must match");
  const { d } = setup();
  writeFileSync(join(d.store.root, "agents.json"), JSON.stringify(AGENTS));
  await expect(runDelegate(d, parse(["delegate", "nobody", "--detach", "--text", "x"]), "nobody")).rejects.toThrow(
    "no agent nobody",
  );
  await expect(runDelegate(d, parse(["delegate", "endo", "--text", "x", "--text-file", "f"]), "endo")).rejects.toThrow(
    "not both",
  );
});

test("dori delegate --detach reports a systemd-run failure and exits 1", async () => {
  const { code, out } = await detached({}, ["--text", "x"], {
    code: 1,
    stdout: "",
    stderr: "Failed to connect to bus",
  });
  expect(code).toBe(1);
  expect(out).toEqual(["DELEGATE_FAILED bido: systemd-run exited 1: Failed to connect to bus"]);
});
