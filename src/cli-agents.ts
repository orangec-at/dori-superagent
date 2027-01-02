import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { agentLine, agentsPath, DELEGATE_EXIT, type Delegation, delegate, loadAgents } from "./agents.ts";
import { syncAvatars } from "./board-avatars.ts";
import { runLinks } from "./cli-board.ts";
import { type Args, need, one, textOf } from "./cli-args.ts";
import { botActivity, delegateRuns } from "./autopilot-store.ts";
import { hostPath } from "./grokbot.ts";
import { refuseSecrets } from "./guard.ts";
import type { Deps } from "./harness.ts";
import { Refusal } from "./refusal.ts";
import { KEY_RE } from "./store-types.ts";
import { onHost } from "./runtime/exec.ts";

/** `dori agents [map|avatars]`: the bots agents.json lists, the board's 연결 tab, or their pictures. */
export async function runAgents(d: Deps, x: string | undefined): Promise<number> {
  if (x === "map") return runLinks(d);
  const agents = loadAgents(d.store.root);
  if (x === "avatars") for (const line of await syncAvatars(d.exec, d.store.root, agents)) console.log(line);
  if (x === "avatars") return 0;
  if (agents.length === 0) console.log(`NO_AGENTS ${agentsPath(d.store.root)}`);
  for (const agent of agents) console.log(agentLine(agent));
  return 0;
}

const timeoutMs = (a: Args): number => {
  const seconds = Number(one(a, "timeout") ?? "600");
  if (!(seconds > 0)) throw new Refusal("--timeout must be a positive number of seconds");
  return seconds * 1000;
};

/**
 * Prints an answer to stdout or `DELEGATE_<OUTCOME> <name>: <why>` to stderr, then for a failed run of a known kind
 * `DELEGATE_KIND <kind> [resumeAt=<iso>] [attempts=N]`; returns the exit code.
 */
function printDelegation(name: string, r: Delegation): number {
  if (r.outcome === "ok") process.stdout.write(r.output);
  else console.error(`DELEGATE_${r.outcome.toUpperCase()} ${name}: ${r.output}`);
  if (r.outcome === "failed" && r.kind !== undefined && r.kind !== "unknown")
    console.error(
      `DELEGATE_KIND ${r.kind}${r.resumeAt !== undefined ? ` resumeAt=${new Date(r.resumeAt).toISOString()}` : ""}${r.attempts ? ` attempts=${r.attempts}` : ""}`,
    );
  return DELEGATE_EXIT[r.outcome];
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const WAIT_POLL_MS = 10_000;

/**
 * Waits until `name` has no running delegation (botActivity over delegate-runs.jsonl and delegations.jsonl), checking
 * every pollMs; prints one WAITING_IDLE line when it has to wait. False when limitMs passes first.
 */
async function waitIdle(
  home: string,
  name: string,
  limitMs: number,
  o: { now: () => number; wait?: (ms: number) => Promise<void>; pollMs?: number },
): Promise<boolean> {
  const start = o.now();
  const poll = o.pollMs ?? WAIT_POLL_MS;
  let said = false;
  for (;;) {
    const now = o.now();
    const runs = delegateRuns(home);
    if (!botActivity(runs, now).get(name)?.busy) return true;
    const run = runs.findLast((r) => r.agent === name && r.endedAt === undefined && r.until > now);
    const left = start + limitMs - now;
    if (left <= 0) return false;
    if (!said)
      console.error(
        `WAITING_IDLE ${name}: a delegation since ${new Date(run?.at ?? now).toISOString()} is running (${run?.text.slice(0, 60) ?? ""}); up to ${Math.ceil(left / 1000)}s`,
      );
    said = true;
    await (o.wait ?? sleep)(Math.min(poll, left));
  }
}

/** The instruction: the file --text-file names, else --text or stdin. */
async function instruction(a: Args): Promise<string> {
  const file = one(a, "text-file");
  if (file === undefined) return textOf(a);
  if (one(a, "text") !== undefined) throw new Refusal("give --text or --text-file, not both");
  const text = readFileSync(file, "utf8");
  if (!text.trim()) throw new Refusal(`the instruction file ${file} is empty`);
  return text;
}

/**
 * `--detach`: the same delegation as a systemd user service (never `--scope`, which stays in the caller's process tree
 * and dies with the lead's session). The text goes by file so the unit's ExecStart never holds it; only PATH and
 * DORI_HOME are passed, never a secret. Prints `DELEGATE_DETACHED <name> unit=U log=L` and returns at once.
 */
async function detach(
  d: Deps,
  a: Args,
  name: string,
  env: Readonly<Record<string, string | undefined>>,
): Promise<number> {
  const home = d.store.root;
  // Checked here: once detached, a wrong name or mission would only fail inside the unit's log.
  if (!loadAgents(home).some((b) => b.name === name)) throw new Refusal(`no agent ${name} in ${agentsPath(home)}`);
  const mission = one(a, "mission");
  if (mission !== undefined && !KEY_RE.test(mission)) throw new Refusal(`--mission must match ${KEY_RE}`);
  const unit = `dori-delegate-${name}-${d.now()}`;
  const given = one(a, "text-file");
  // The unit runs in DORI_HOME, so a relative path is made absolute against this cwd.
  const file = given === undefined ? join(home, "delegate-texts", `${unit}.txt`) : resolve(given);
  const text = await instruction(a);
  // delegate checks it again right before sending; here a refusal is seen at once and not only in the unit's log.
  refuseSecrets(home, { text });
  if (given === undefined) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text, { mode: 0o600 });
  }
  const log = join(home, "delegate-logs", `${unit}.log`);
  mkdirSync(dirname(log), { recursive: true });
  const inner = ["delegate", name, "--text-file", file, "--timeout", String(timeoutMs(a) / 1000)];
  for (const flag of ["mission", "wait-timeout"]) {
    const v = one(a, flag);
    if (v !== undefined) inner.push(`--${flag}`, v);
  }
  if (one(a, "wait-idle") !== undefined) inner.push("--wait-idle");
  const r = await d.exec("systemd-run", [
    "--user",
    "--collect",
    "--unit",
    unit,
    "-p",
    `StandardOutput=append:${log}`,
    "-p",
    `StandardError=append:${log}`,
    "--setenv",
    `PATH=${env["PATH"] ?? ""}`,
    "--setenv",
    `DORI_HOME=${home}`,
    "--setenv",
    "DORI_DELEGATE_DETACHED=1",
    "--working-directory",
    home,
    "--",
    process.execPath,
    join(import.meta.dir, "cli.ts"),
    ...inner,
  ]);
  if (r.code !== 0) {
    console.error(`DELEGATE_FAILED ${name}: systemd-run exited ${r.code}: ${(r.stderr || r.stdout).trim()}`);
    return 1;
  }
  console.log(`DELEGATE_DETACHED ${name} unit=${unit} log=${log}`);
  return 0;
}

/** `dori delegate <name> --text T|--text-file F [--timeout S] [--mission ID] [--wait-idle [--wait-timeout S]] [--detach]`. */
export async function runDelegate(
  d: Deps,
  a: Args,
  x: string | undefined,
  wait?: (ms: number) => Promise<void>,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<number> {
  const name = need(x, "agent name");
  if (one(a, "detach") !== undefined) return detach(d, a, name, env);
  const ms = timeoutMs(a);
  const text = await instruction(a);
  const mission = one(a, "mission");
  if (one(a, "wait-idle") !== undefined) {
    const limit = Number(one(a, "wait-timeout") ?? "7200");
    if (!(limit > 0)) throw new Refusal("--wait-timeout must be a positive number of seconds");
    if (!(await waitIdle(d.store.root, name, limit * 1000, { now: d.now, ...(wait ? { wait } : {}) }))) {
      console.error(`DELEGATE_WAIT_TIMEOUT ${name}: still busy after ${limit}s`);
      return 124;
    }
  }
  const r = await delegate(d.exec, name, text, {
    home: d.store.root,
    timeoutMs: ms,
    now: d.now,
    // A --detach run (DORI_DELEGATE_DETACHED, set by detach) gets a first log line at once; a plain run prints as
    // before. Not INVOCATION_ID: every process under systemd has it, a CI runner's included.
    ...(env["DORI_DELEGATE_DETACHED"] ? { say: (line: string) => console.error(line) } : {}),
    ...(mission !== undefined ? { mission } : {}),
  });
  return printDelegation(name, r);
}

/** What the primary Grok Bot is asked to do to make a new one. */
export const grokCreateText = (name: string, job: string, env: string): string =>
  [
    `새 Grok Bot 만들기: 이름 ${name}`,
    `맡을 일: ${job}`,
    "승인 경계: 게시·전송·구매·삭제는 초안까지만 하고 사람에게 넘긴다.",
    `이 새 봇에도 웹훅 트리거 루틴을 만들고, 그 URL과 키를 이 컴퓨터(Your computer)의 ${env} 에 GROK_WEBHOOK_URL=... 과 GROK_WEBHOOK_KEY=... 두 줄로 써라. 키는 그 파일 밖 어디에도 쓰지 마라.`,
    "끝나면 만든 봇의 이름과 루틴 이름을 reply_path 에 써라.",
  ].join("\n");

/**
 * `dori grok create <name> --job J`: the first Grok Bot in agents.json is asked, through its webhook, to make a new bot
 * with its own webhook routine whose key it writes beside its own key file. When the answer comes and that key file
 * exists, the agents.json entry for the new bot is printed (`AGENT_ENTRY {...}`); agents.json itself is never edited.
 */
export async function runGrok(d: Deps, a: Args, x: string | undefined): Promise<number> {
  if (x !== "create") throw new Refusal("usage: dori grok create <name> --job J [--timeout S]");
  const name = need(a.pos[2], "new bot name");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name))
    throw new Refusal("the new bot's name must be letters, digits, . _ -");
  const job = need(one(a, "job"), "--job");
  const agents = loadAgents(d.store.root);
  if (agents.some((b) => b.name === name)) throw new Refusal(`${name} is already in ${agentsPath(d.store.root)}`);
  const primary = agents.find((b) => b.grok !== undefined);
  if (primary?.grok === undefined) throw new Refusal(`no Grok Bot (kind grokbot) in ${agentsPath(d.store.root)}`);
  const env = `${dirname(primary.grok.env)}/${name}.env`;
  const r = await delegate(d.exec, primary.name, grokCreateText(name, job, env), {
    home: d.store.root,
    timeoutMs: timeoutMs(a),
    now: d.now,
  });
  const code = printDelegation(primary.name, r);
  if (code !== 0) return code;
  const made = await onHost(d.exec, primary.host, `[ -f ${hostPath(env)} ]`).catch(() => ({ code: -1 }));
  if (made.code !== 0) {
    console.error(`GROK_ENV_MISSING ${name}: ${env} not on ${primary.host || "this machine"} yet`);
    return 1;
  }
  const entry = {
    name,
    kind: "grokbot",
    host: primary.host,
    profile: "",
    role: "",
    description: job.slice(0, 200),
    grok: { env, outbox: primary.grok.outbox },
  };
  console.log(`AGENT_ENTRY ${JSON.stringify(entry)}`);
  return 0;
}
