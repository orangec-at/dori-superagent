// What became of each delegation the autopilot handed out. A delegation that failed, timed out or never started is
// released, so its task can be handed out again, and the lead is told; after MAX_RELEASES it stays held instead. A
// rate or usage limit holds the task and its bot until the reset instead (not counted); a failure that needs fixing
// holds it at once (failure.ts). One that ended ok has its roadmap line checked off when its outputs are there
// (autopilot-checkoff.ts).
import { type Agent, loadAgents } from "./agents.ts";
import { checkOff, type FreshCheck, freshHere } from "./autopilot-checkoff.ts";
import { RemoteBudget, remoteFresh } from "./autopilot-remote.ts";
import {
  type Assignment,
  assignmentKey,
  assignmentState,
  delegateEnds,
  delegateRuns,
  readAssignments,
  recordAssignment,
} from "./autopilot-store.ts";
import { causeLine, DEFAULT_RESUME_MS, type Failure } from "./failure.ts";
import type { Deps } from "./harness.ts";
import type { Roadmap } from "./roadmap.ts";

export const MAX_RELEASES = 2;
/** Rate-limit releases in a row after which a task stops instead of resuming again. */
export const MAX_LIMITS = 3;
/** A delegation with no start line this long after it was handed out never ran (its process could not start). */
export const NEVER_STARTED_MS = 15 * 60_000;

/** The marker every autopilot delegation text opens with, so its start and end lines can be found again. */
export const taskTag = (project: string, task: string): string => `[autopilot ${project} ${task}]`;

type Ended = { readonly outcome: string; readonly failure?: Failure; readonly cause?: string };

/**
 * "ok", a failure outcome with its kind and cause line, or undefined while the delegation may still be running. A
 * delegations.jsonl line written before kinds were recorded is `unknown` (its output kept only its start).
 */
function outcomeOf(d: Deps, a: Assignment): Ended | undefined {
  const home = d.store.root;
  const tag = taskTag(a.project, a.task);
  const ours = (x: { agent: string; text: string; at: number }) =>
    x.agent === a.bot && x.text.startsWith(tag) && x.at >= a.at;
  const end = delegateEnds(home).findLast(ours);
  if (end?.outcome === "ok") return { outcome: "ok" };
  if (end !== undefined) {
    const failure: Failure =
      end.kind !== undefined
        ? { kind: end.kind, ...(end.resumeAt !== undefined ? { resumeAt: end.resumeAt } : {}) }
        : end.outcome === "timeout"
          ? { kind: "transient" }
          : { kind: "unknown" };
    return { outcome: end.outcome, failure, cause: causeLine(end.output) };
  }
  const start = delegateRuns(home).findLast(ours);
  if (start !== undefined) return start.until < d.now() ? { outcome: "lost (no end recorded)" } : undefined;
  return d.now() - a.at >= NEVER_STARTED_MS ? { outcome: "never started" } : undefined;
}

/** The bots agents.json names; undefined when it cannot be read (no ok delegation is checked off then). */
function agentsOrNone(home: string): Agent[] | undefined {
  try {
    return loadAgents(home);
  } catch {
    return undefined;
  }
}

/** Checks every delegation still held: releases the failed ones, checks off the verified ones; one lead line each. */
export async function checkOutcomes(d: Deps, roadmaps: readonly Roadmap[]): Promise<string[]> {
  const home = d.store.root;
  const { latest, releases, limits } = assignmentState(readAssignments(home), d.now());
  const agents = agentsOrNone(home);
  const budget = new RemoteBudget();
  try {
    return await sweep();
  } finally {
    budget.stop();
  }

  async function sweep(): Promise<string[]> {
    const out: string[] = [];
    // Newest hand-out first: a backlog of old remote checks must not spend the shared budget before a fresh one.
    for (const a of [...latest.values()].sort((a, b) => b.at - a.at)) {
      if (a.kind !== "delegate") continue;
      const ended = outcomeOf(d, a);
      // A bot agents.json does not name (or no readable agents.json) is never guessed to be on this machine.
      const bot = agents?.find((x) => x.name === a.bot);
      if (ended?.outcome === "ok" && bot !== undefined) {
        const fresh: FreshCheck =
          bot.host === "" ? freshHere : (paths, since) => remoteFresh(d.exec, bot.host, paths, since, budget);
        const line = await checkOff(d, a, roadmaps, fresh);
        if (line !== undefined) out.push(line);
      }
      if (ended === undefined || ended.outcome === "ok") continue;
      out.push(release(a, ended));
    }
    return out;
  }

  /**
   * Records the release and returns the lead's line. A limit is not retried: the task and its bot wait for the reset,
   * until MAX_LIMITS in a row stop it (a fixed error read as a limit must not loop forever). A failure that needs fixing
   * stops the task at once. Any other counts toward MAX_RELEASES.
   */
  function release(a: Assignment, { outcome, failure, cause }: Ended): string {
    const kind = failure?.kind ?? "unknown";
    const base = { ...a, at: d.now(), kind: "release" as const, outcome, failure: kind };
    const head = `${a.bot} ${a.project}: ${a.text}`;
    if (kind === "ratelimit" && (limits.get(assignmentKey(a)) ?? 0) + 1 >= MAX_LIMITS) {
      recordAssignment(home, { ...base, final: true });
      return `[AUTOPILOT 실패] ${head} (한도 ${MAX_LIMITS}번 연속: ${cause}) -> 멈춤: 한도가 아닌 고정 오류일 수 있으니 확인해 주세요`;
    }
    if (kind === "ratelimit") {
      const resumeAt = failure?.resumeAt ?? d.now() + DEFAULT_RESUME_MS;
      recordAssignment(home, { ...base, resumeAt });
      const when = new Date(resumeAt).toISOString().slice(0, 16);
      return `[AUTOPILOT 한도] ${head} (${outcome}: ${cause}) -> 재시도 안 함, ${when}Z에 자동 재개`;
    }
    if (kind === "fatal") {
      recordAssignment(home, { ...base, final: true });
      return `[AUTOPILOT 실패] ${head} (고쳐야 풀림: ${cause}) -> 즉시 멈춤: 원인을 고친 뒤 로드맵 줄을 고치거나 [x]로 닫아 주세요`;
    }
    const final = (releases.get(assignmentKey(a)) ?? 0) + 1 >= MAX_RELEASES;
    recordAssignment(home, { ...base, ...(final ? { final } : {}) });
    const why =
      kind === "transient" && outcome === "failed" ? `${outcome}, 잠깐 문제 재시도 후에도: ${cause}` : outcome;
    return (
      `[AUTOPILOT 실패] ${head} (${why}) -> ` +
      (final ? `${MAX_RELEASES}번 실패해 멈춤: 로드맵에서 고치거나 [x]로 닫아 주세요` : "다시 배정 대기")
    );
  }
}
