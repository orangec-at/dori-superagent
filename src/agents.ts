import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { shq } from "./delivery.ts";
import { classifyFailure, type Failure, type FailureKind, RETRY_DELAYS_MS, RETRY_WITHIN_MS } from "./failure.ts";
import { grokPollMs, grokRun } from "./grokbot.ts";
import { Refusal } from "./refusal.ts";
import type { Exec, ExecResult } from "./runtime/exec.ts";
import { KEY_RE } from "./store-types.ts";

/**
 * Where a Grok Bot's webhook key file and answer folder are on its host (`~/...` or absolute). The key file holds
 * GROK_WEBHOOK_URL= and GROK_WEBHOOK_KEY= lines and is only ever read on that host.
 */
export type GrokConfig = { readonly env: string; readonly outbox: string };

/**
 * A bot dori can hand work to: a hermes profile on this machine (empty host) or on another one reached over ssh, or
 * a Grok Bot (agents.json `"kind": "grokbot"`, then `grok` is set) reached through its routine's webhook.
 * `DORI_HOME/agents.json` lists them; `roles.json` stays for the pane roles (lead, duty).
 */
export type Agent = {
  readonly name: string;
  readonly host: string;
  readonly profile: string;
  readonly role: string;
  readonly description: string;
  /** A picture for the board: a path, absolute, `~/…` or relative to DORI_HOME (see board-avatars.ts). */
  readonly avatar?: string;
  readonly grok?: GrokConfig;
};

const WORD = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// An ssh destination: [user@]host. It never starts with "-", so ssh cannot read it as an option.
const HOST = /^(?:[A-Za-z0-9][A-Za-z0-9._-]*@)?[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** True for a `[user@]host` ssh may be given; anything else (an option, a space, a quote) must never reach ssh. */
export const isSshHost = (host: string): boolean => HOST.test(host);
// A path on the bot's host: `~/...` or absolute, plain characters only, no `..`.
const HOST_PATH = /^(?:~\/|\/)(?!.*\.\.)[A-Za-z0-9._/-]+$/;

export const agentsPath = (home: string): string => join(home, "agents.json");

/** The configured agents; none when agents.json does not exist. A malformed file is refused with what is wrong. */
export function loadAgents(home: string): Agent[] {
  const path = agentsPath(home);
  if (!existsSync(path)) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new Refusal(`${path} is not JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!Array.isArray(raw)) throw new Refusal(`${path} must be an array of {name, host, profile, role, description}`);
  return raw.map((entry: unknown, i): Agent => {
    const e = (entry ?? {}) as Record<string, unknown>;
    const field = (k: string): string => {
      const v = e[k] ?? "";
      if (typeof v !== "string") throw new Refusal(`${path} entry ${i}: ${k} must be a string`);
      return v;
    };
    const agent = {
      name: field("name"),
      host: field("host"),
      profile: field("profile"),
      role: field("role"),
      description: field("description"),
    };
    if (e["avatar"] !== undefined && typeof e["avatar"] !== "string")
      throw new Refusal(`${path} entry ${i}: avatar must be a string`);
    const kind = e["kind"] ?? "hermes";
    if (kind !== "hermes" && kind !== "grokbot")
      throw new Refusal(`${path} entry ${i}: kind must be hermes or grokbot`);
    if (!WORD.test(agent.name)) throw new Refusal(`${path} entry ${i}: name must match ${WORD}`);
    if (!(kind === "grokbot" && agent.profile === "") && !WORD.test(agent.profile))
      throw new Refusal(`${path} entry ${i}: profile must match ${WORD}`);
    if (agent.host !== "" && !HOST.test(agent.host))
      throw new Refusal(`${path} entry ${i}: host must be empty (this machine) or [user@]host`);
    const withAvatar =
      typeof e["avatar"] === "string" && e["avatar"] !== "" ? { ...agent, avatar: e["avatar"] } : agent;
    return kind === "grokbot"
      ? { ...withAvatar, grok: grokConfig(e["grok"], agent.name, `${path} entry ${i}`) }
      : withAvatar;
  });
}

/** A Grok Bot's paths: `grok.env` (default ~/.dori-grok/<name>.env) and `grok.outbox` (default ~/.dori-grok/outbox). */
function grokConfig(raw: unknown, name: string, where: string): GrokConfig {
  const g = (raw ?? {}) as Record<string, unknown>;
  const path = (k: string, fallback: string): string => {
    const v = g[k] ?? fallback;
    if (typeof v !== "string" || !HOST_PATH.test(v))
      throw new Refusal(`${where}: grok.${k} must be ~/... or an absolute path (letters, digits, . _ - /)`);
    return v.replace(/\/+$/, "");
  };
  return { env: path("env", `~/.dori-grok/${name}.env`), outbox: path("outbox", "~/.dori-grok/outbox") };
}

/**
 * The process that runs one instruction on the agent, as an argv array: the text is one argument and never part of a
 * local shell string. ssh hands its command to the remote shell, so there every word is quoted to arrive as one.
 */
export function delegateCommand(agent: Agent, text: string): { cmd: string; argv: string[] } {
  const argv = ["-p", agent.profile, "chat", "-Q", "-q", text];
  if (agent.host === "") return { cmd: "hermes", argv };
  return { cmd: "ssh", argv: [agent.host, ["hermes", ...argv].map(shq).join(" ")] };
}

export type DelegateOutcome = "ok" | "failed" | "timeout";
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
  const at = o.now();
  // The start, for the board's 에이전트 tab: the delegations.jsonl line with the same at and agent below ends it.
  const start = { at: new Date(at).toISOString(), agent: name, text: text.slice(0, 200) };
  appendFileSync(
    join(o.home, "delegate-runs.jsonl"),
    `${JSON.stringify({ ...start, until: new Date(at + o.timeoutMs).toISOString() })}\n`,
  );
  const deadline = at + o.timeoutMs;
  const once = async (): Promise<Run & { quick: boolean }> => {
    const from = o.now();
    const r = await runOnce(exec, agent, text, at, Math.max(deadline - from, 0), o.timeoutMs);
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
    if (o.now() + pause >= deadline) break;
    await (o.wait ?? sleep)(pause);
    const next = await once();
    attempts++;
    // A retry that runs out of time keeps the failure before it, which says what went wrong.
    if (next.d.outcome === "timeout") break;
    run = next;
  }
  const d: Delegation = { ...run.d, ...failureOf(run), ...(attempts > 1 ? { attempts } : {}) };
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
): Promise<Run> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const { run, stop } = agent.grok
    ? grokRun(exec, agent.host, agent.grok, text, at, grokPollMs())
    : hermesRun(exec, agent, text);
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
export const DELEGATE_EXIT: Record<DelegateOutcome, number> = { ok: 0, failed: 1, timeout: 124 };

export const agentLine = (a: Agent): string =>
  `${a.name} ${a.host || "local"} ${a.grok ? "grokbot" : a.profile} ${a.role || "-"}${a.description ? ` - ${a.description}` : ""}`;
