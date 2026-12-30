import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Agent } from "./agents.ts";
import { tailJson } from "./running-delegations.ts";

/** How far an assistant may go on its own, as the team's written rules say it. */
export type Scope = "read" | "inside" | "ask";
export const SCOPE_WORD: Record<Scope, string> = {
  read: "읽기만",
  inside: "우리 안에서 일하기",
  ask: "밖으로 보내기는 재일 님 확인",
};
/** `from`: where the rule is written; `quietHours`: a scheduled bot silent for longer than this has stopped. */
export type BotRule = { scope: Scope | null; from: string | null; quietHours: number | null };
const NO_RULE: BotRule = { scope: null, from: null, quietHours: null };

/**
 * Muse comes by every 15 minutes or sooner (753 visits, 2026-12-29 to 30; longest gap 20.6 minutes), so one missed visit
 * is a gap of 30 to 36 minutes and two are 45.
 */
export const MUSE_QUIET_MS = 40 * 60_000;

/**
 * DORI_HOME/bot-rules.json, keyed by agents.json name (and `muse`): `{ scope, from, quietHours }`. A bot it does not
 * list, a value it cannot use or a malformed file is no known rule: it never fails the board.
 */
export function botRules(home: string): (name: string) => BotRule {
  let all: Record<string, Record<string, unknown> | undefined> = {};
  try {
    all = Object(JSON.parse(readFileSync(join(home, "bot-rules.json"), "utf8")));
  } catch {
    return () => NO_RULE;
  }
  return (name) => {
    const { scope, from, quietHours } = all[name] ?? {};
    return {
      scope: typeof scope === "string" && Object.hasOwn(SCOPE_WORD, scope) ? (scope as Scope) : null,
      from: typeof from === "string" ? from : null,
      quietHours: typeof quietHours === "number" ? quietHours : null,
    };
  };
}

export type MusePresence = { at: number | null; unread: number | null; state: "stopped" | "blocked" | null };

/**
 * Muse's last visit to its inbox, how many messages it has not read (null when its read mark is unreadable), and whether
 * it stopped coming or DORI_HOME/muse/BLOCKED keeps it out on purpose.
 */
export function musePresence(home: string, now: number): MusePresence {
  const dir = join(home, "muse");
  const visits = tailJson(join(dir, "audit.jsonl"))
    .filter((v) => Array.isArray(v["cmd"]) && v["cmd"][0] === "inbox")
    .map((v) => auditTime(v["at"]));
  const at = visits.findLast((t) => !Number.isNaN(t)) ?? null;
  const read = (name: string): string =>
    existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8").trim() : "";
  const inbox = read("inbox.jsonl");
  const sent = inbox === "" ? 0 : inbox.split("\n").length;
  const seen = Number(read("inbox.seen"));
  const stopped = at !== null && now - at > MUSE_QUIET_MS;
  return {
    at,
    unread: Number.isInteger(seen) ? Math.max(0, sent - seen) : null,
    state: existsSync(join(dir, "BLOCKED")) ? "blocked" : stopped ? "stopped" : null,
  };
}

/** audit.jsonl times look like 2026-11-16T21:11:53+0900; the offset gets its colon so every engine parses it. */
export const auditTime = (v: unknown): number => Date.parse(String(v).replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));

/** When a Grok Bot last left its own file (`<name>-...`) in its answer folder, from the drop.log beside that folder. */
export function lastDrop(a: Agent): number | null {
  if (!a.grok || a.host !== "") return null;
  const log = join(dirname(a.grok.outbox.replace(/^~(?=\/)/, homedir())), "drop.log");
  if (!existsSync(log)) return null;
  const line = readFileSync(log, "utf8")
    .split("\n")
    .findLast((l) => l.split(" ")[1] === "OK" && l.split(" ")[2]?.startsWith(`${a.name}-`));
  return line ? Date.parse(line.split(" ")[0]!) : null;
}
