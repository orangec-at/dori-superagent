// Delegations started and not ended, read from the tails of delegate-runs.jsonl and delegations.jsonl.
import { closeSync, existsSync, openSync, readSync, statSync } from "node:fs";
import { join } from "node:path";
import { DELEGATION_TAIL_BYTES, delegations } from "./board-bots.ts";

const TAIL_BYTES = 256 * 1024;

/** The parsed JSON objects of a file's last lines; a line cut by the tail or not JSON is skipped. */
export function tailJson(path: string): Record<string, unknown>[] {
  if (!existsSync(path)) return [];
  const size = statSync(path).size;
  const buf = Buffer.alloc(Math.min(size, TAIL_BYTES));
  const fd = openSync(path, "r");
  try {
    readSync(fd, buf, 0, buf.length, size - buf.length);
  } finally {
    closeSync(fd);
  }
  return buf
    .toString("utf8")
    .split("\n")
    .flatMap((l) => {
      try {
        const v = JSON.parse(l) as unknown;
        return v && typeof v === "object" && !Array.isArray(v) ? [v as Record<string, unknown>] : [];
      } catch {
        return [];
      }
    });
}

/** `start`: the pid's start time (procStart), absent in lines written before it was recorded. */
export type RunningDelegation = { at: string; agent: string; text: string; until: number } & Proc;
type Proc = { pid?: number | undefined; start?: string | undefined };

/**
 * Delegations started (delegate-runs.jsonl) whose end (the delegations.jsonl line with the same at and agent) is not
 * written. The end lines carry the agent's output and so fill the tail read far sooner than the start lines: once
 * delegations.jsonl is longer than its tail, a start older than the oldest end read is not counted, its end may simply
 * be out of reach.
 */
export function runningDelegations(home: string): RunningDelegation[] {
  const ends = delegations(home);
  const ended = new Set(ends.map((d) => `${d.agent} ${d.at}`));
  const path = join(home, "delegations.jsonl");
  const cut = existsSync(path) && statSync(path).size > DELEGATION_TAIL_BYTES && ends.length > 0;
  const oldest = cut ? Math.min(...ends.map((d) => Date.parse(d.at))) : Number.NEGATIVE_INFINITY;
  return tailJson(join(home, "delegate-runs.jsonl")).flatMap((v) => {
    const [at, agent, until, pid, start] = [v["at"], v["agent"], Date.parse(String(v["until"])), v["pid"], v["start"]];
    if (typeof at !== "string" || typeof agent !== "string" || Number.isNaN(until) || ended.has(`${agent} ${at}`))
      return [];
    if (!(Date.parse(at) >= oldest)) return [];
    const proc: Proc = {
      pid: typeof pid === "number" ? pid : undefined,
      start: typeof start === "string" ? start : undefined,
    };
    return [{ at, agent, text: String(v["text"] ?? ""), until, ...proc }];
  });
}
