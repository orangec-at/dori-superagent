import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { shq } from "./delivery.ts";
import { classifyFailure, type Failure, type FailureKind, RETRY_DELAYS_MS, RETRY_WITHIN_MS } from "./failure.ts";
import { grokPollMs, grokRun } from "./grokbot.ts";
import { refuseSecrets } from "./guard.ts";
import { Refusal } from "./refusal.ts";
import type { Exec, ExecResult } from "./runtime/exec.ts";
import { procStart } from "./self-update-restart.ts";
import { KEY_RE } from "./store-types.ts";

import { type Agent, agentsPath, loadAgents } from "./agents-registry.ts";

export { type Agent, agentsPath, type GrokConfig, isSshHost, loadAgents } from "./agents-registry.ts";

/**
 * The process that runs one instruction on the agent, as an argv array: the text is one argument and never part of a
 * local shell string. ssh hands its command to the remote shell, so there every word is quoted to arrive as one.
 */
export function delegateCommand(agent: Agent, text: string): { cmd: string; argv: string[] } {
  const argv = ["-p", agent.profile, "chat", "-Q", "-q", text];
  if (agent.host === "") return { cmd: "hermes", argv };
  return { cmd: "ssh", argv: [agent.host, ["hermes", ...argv].map(shq).join(" ")] };
}

/** `killed`: SIGTERM or SIGINT stopped the run (a lead session that ended took it down, or a person stopped it). */
export type DelegateOutcome = "ok" | "failed" | "timeout" | "killed";
/**
 * `kind` (failed and timed-out runs): what kind of failure it was (failure.ts); `resumeAt`: a limit's reset time.
 * `attempts`: how many times it ran, more than one when transient failures were retried.
 */
export type Delegation = {
  readonly outcome: DelegateOutcome;
  readonly code: number | null;
  readonly output: string;
  readonly kind?: FailureKind;
  readonly resumeAt?: number;
  readonly attempts?: number;
};

/**
 * `mission`: a mission id (lane-key shape) the board groups this run under; written to the log line as is. `wait`: the
 * pause before a retry (tests pass one that returns at once).
 */
export type DelegateOptions = {
  readonly home: string;
  readonly timeoutMs: number;
  readonly now: () => number;
  readonly mission?: string;
  readonly wait?: (ms: number) => Promise<void>;
  /** The pid written to the start line (default this process), which `dori lead rotate` traces to the lead's agent. */
  readonly pid?: number;
  /** Gets `DELEGATE_STARTED <name> pid=N` before the agent runs, so a log that is still empty otherwise shows it began. */
  readonly say?: (line: string) => void;
  /** Calls `stop` on SIGTERM or SIGINT and returns how to stop listening (tests send their own signal). */
  readonly signals?: (stop: () => void) => () => void;
};

const processSignals = (stop: () => void): (() => void) => {
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  return () => {
    process.off("SIGTERM", stop);
    process.off("SIGINT", stop);
  };
};

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** One run on the agent, as a promise of its result, and how to stop it when it runs out of time. */
export type AgentRun = { readonly run: Promise<ExecResult>; readonly stop: () => void };

function hermesRun(exec: Exec, agent: Agent, text: string): AgentRun {
  const { cmd, argv } = delegateCommand(agent, text);
  let proc: { kill(): void } | undefined;
  const run = exec(cmd, argv, { onSpawn: (p) => (proc = p) }).catch(
    (e: unknown): ExecResult => ({ code: -1, stdout: "", stderr: `could not run ${cmd}: ${String(e)}` }),
  );
  return { run, stop: () => proc?.kill() };
}

/**
 * Runs the instruction on the named agent, waits at most timeoutMs in all, and appends one line to delegations.jsonl.
 * A transient failure is run again after each RETRY_DELAYS_MS pause that still fits in the time left.
 */
export async function delegate(exec: Exec, name: string, text: string, o: DelegateOptions): Promise<Delegation> {
  const agents = loadAgents(o.home);
  const agent = agents.find((a) => a.name === name);
  if (agent === undefined)
    throw new Refusal(
      `no agent ${name} in ${agentsPath(o.home)}${agents.length ? ` (known: ${agents.map((a) => a.name).join(", ")})` : ""}`,
    );
  if (!text.trim()) throw new Refusal("the instruction is empty: give --text or pipe it on stdin");
  if (o.mission !== undefined && !KEY_RE.test(o.mission)) throw new Refusal(`--mission must match ${KEY_RE}`);
  refuseSecrets(o.home, { text });
  const at = o.now();
  // The start, for the board's 에이전트 tab: the delegations.jsonl line with the same at and agent below ends it.
  const start = { at: new Date(at).toISOString(), agent: name, text: text.slice(0, 200) };
  const pid = o.pid ?? process.pid;
  appendFileSync(
    join(o.home, "delegate-runs.jsonl"),
    // `start` (the pid's start time) lets `dori lead rotate` tell this process from a later one that got the same pid.
    `${JSON.stringify({ ...start, until: new Date(at + o.timeoutMs).toISOString(), pid, start: procStart(pid) })}\n`,
  );
  o.say?.(`DELEGATE_STARTED ${name} pid=${pid}`);
  // A signal stops the agent and still writes the end line, so the board and --wait-idle do not wait on a dead run.
  let killed = false;
  let stopRun = (): void => {};
  const off = (o.signals ?? processSignals)(() => {
    killed = true;
    stopRun();
  });
  try {
    return await delegateRuns(
      exec,
      agent,
      text,
      o,
      at,
      start,
      () => killed,
      (stop) => {
        // A signal that came while the agent was being spawned stops it as soon as there is something to stop.
        stopRun = stop;
        if (killed) stop();
      },
    );
  } finally {
    off();
  }
}

async function delegateRuns(
  exec: Exec,
  agent: Agent,
  text: string,
  o: DelegateOptions,
  at: number,
  start: { at: string; agent: string; text: string },
  killed: () => boolean,
  onRun: (stop: () => void) => void,
): Promise<Delegation> {
  const deadline = at + o.timeoutMs;
  const once = async (): Promise<Run & { quick: boolean }> => {
    const from = o.now();
    const r = await runOnce(exec, agent, text, at, Math.max(deadline - from, 0), o.timeoutMs, onRun);
    return { ...r, quick: o.now() - from < RETRY_WITHIN_MS };
  };
  // Only stderr is sorted: a failed run's stdout is the bot's own words, which may say anything ("added rate limit").
  const failureOf = (r: Run): Failure | undefined =>
    r.d.outcome === "ok"
      ? undefined
      : r.d.outcome === "timeout"
        ? { kind: "transient" }
        : r.fromStderr
          ? classifyFailure(r.d.output, o.now())
          : { kind: "unknown" };
  let run = await once();
  let attempts = 1;
  for (const pause of RETRY_DELAYS_MS) {
    // A retry runs the whole instruction again, so only a hermes run that never got going is retried: it failed within
    // RETRY_WITHIN_MS with nothing on stdout (`chat -Q` prints only the final answer, so a run cut off mid-work is
    // silent too, but not quick). Never a Grok Bot's, whose request id and answer file would repeat.
    const started = run.spoke || !run.quick;
    if (agent.grok || started || run.d.outcome !== "failed" || failureOf(run)?.kind !== "transient") break;
    if (killed() || o.now() + pause >= deadline) break;
    await (o.wait ?? sleep)(pause);
    if (killed()) break;
    const next = await once();
    attempts++;
    // A retry that runs out of time keeps the failure before it, which says what went wrong.
    if (next.d.outcome === "timeout") break;
    run = next;
  }
  const d: Delegation = killed()
    ? { outcome: "killed", code: null, output: "stopped by SIGTERM or SIGINT" }
    : { ...run.d, ...failureOf(run), ...(attempts > 1 ? { attempts } : {}) };
  const line = {
    ...start,
    outcome: d.outcome,
    code: d.code,
    // A failure's cause is at the end of its output (a traceback's last line), an answer's start is what it says.
    output: d.outcome === "ok" ? d.output.slice(0, 2000) : d.output.slice(-2000),
    ...(d.kind !== undefined ? { kind: d.kind } : {}),
    ...(d.resumeAt !== undefined ? { resumeAt: new Date(d.resumeAt).toISOString() } : {}),
    ...(attempts > 1 ? { attempts } : {}),
    endedAt: new Date(o.now()).toISOString(),
    ...(o.mission !== undefined ? { mission: o.mission } : {}),
  };
  appendFileSync(join(o.home, "delegations.jsonl"), `${JSON.stringify(line)}\n`);
  return d;
}

/** `spoke`: the agent wrote to stdout, so it may have started the work; `fromStderr`: a failure's output is stderr. */
type Run = { readonly d: Delegation; readonly spoke: boolean; readonly fromStderr: boolean };

/** One run on the agent, killed when it outlives `ms`; a timeout says the whole delegation's `timeoutMs`. */
async function runOnce(
  exec: Exec,
  agent: Agent,
  text: string,
  at: number,
  ms: number,
  timeoutMs: number,
  onRun: (stop: () => void) => void,
): Promise<Run> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const { run, stop } = agent.grok
    ? grokRun(exec, agent.host, agent.grok, text, at, grokPollMs())
    : hermesRun(exec, agent, text);
  onRun(stop);
  const expired = new Promise<"timeout">((r) => (timer = setTimeout(() => r("timeout"), ms)));
  const result = await Promise.race([run, expired]);
  clearTimeout(timer);
  if (result === "timeout") {
    stop();
    const d: Delegation = { outcome: "timeout", code: null, output: `no answer within ${timeoutMs / 1000}s` };
    return { d, spoke: true, fromStderr: false };
  }
  const output = result.code === 0 ? result.stdout : (result.stderr || result.stdout).trim() || "no output";
  const d: Delegation = { outcome: result.code === 0 ? "ok" : "failed", code: result.code, output };
  return { d, spoke: result.stdout.trim() !== "", fromStderr: result.code !== 0 && result.stderr.trim() !== "" };
}

/** `dori delegate` exit codes: 0 the agent answered, 1 it failed or could not start, 124 it ran out of time. */
export const DELEGATE_EXIT: Record<DelegateOutcome, number> = { ok: 0, failed: 1, timeout: 124, killed: 143 };

export const agentLine = (a: Agent): string =>
  `${a.name} ${a.host || "local"} ${a.grok ? "grokbot" : a.profile} ${a.role || "-"}${a.description ? ` - ${a.description}` : ""}`;
