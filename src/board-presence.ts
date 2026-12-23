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

/** Muse asks for its messages about once a minute; its longest gap in the 14 days to 2026-12-23 was 18 minutes. */
const MUSE_QUIET_MS = 30 * 60_000;

/** DORI_HOME/bot-rules.json, keyed by agents.json name (and `muse`); a bot it does not list has no known rule. */
export function botRules(home: string): (name: string) => BotRule {
  const path = join(home, "bot-rules.json");
  const all = existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Record<string, Partial<BotRule>>) : {};
  return (name) => ({ ...NO_RULE, ...all[name] });
}

/** Muse's last visit to its inbox, how many messages it has not read, and whether it stopped coming. */
export function musePresence(home: string, now: number): { at: number | null; unread: number; stopped: boolean } {
  const dir = join(home, "muse");
  const visit = tailJson(join(dir, "audit.jsonl")).findLast((v) => Array.isArray(v["cmd"]) && v["cmd"][0] === "inbox");
  const at = visit ? auditTime(visit["at"]) : null;
  const read = (name: string): string =>
    existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8").trim() : "";
  const inbox = read("inbox.jsonl");
  const sent = inbox === "" ? 0 : inbox.split("\n").length;
  return {
    at,
    unread: Math.max(0, sent - Number(read("inbox.seen"))),
    stopped: at !== null && now - at > MUSE_QUIET_MS,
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
