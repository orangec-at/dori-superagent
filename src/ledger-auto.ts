import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Entry, readLedger, type Status, type Step } from "./ledger.ts";

/**
 * The 장부 tab's entries with the status their own records give them: a line naming a lane follows
 * DORI_HOME/lanes/<key>.json (working or waiting: 진행 중, ready: 재일 님 확인 대기, done: 끝), a line naming a bot
 * follows that bot's delegations started since the line was said (delegate-runs.jsonl starts, delegations.jsonl ends:
 * one still running is 진행 중, all ended is 끝). Nothing is written back; whichever moved last, the lead's
 * `dori ledger set` or the record, decides the status.
 */
const LANE: Record<string, Status> = { working: "working", waiting: "working", ready: "waiting", done: "done" };

const lines = (path: string): Record<string, unknown>[] =>
  existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .flatMap((l) => {
          try {
            const v: unknown = JSON.parse(l);
            return typeof v === "object" && v !== null ? [v as Record<string, unknown>] : [];
          } catch {
            return [];
          }
        })
    : [];

/** The lane's status as a step, never before the line was said (a lane already ready when linked still counts). */
function laneStep(home: string, key: string, since: string): Step | null {
  try {
    const l = JSON.parse(readFileSync(join(home, "lanes", `${key}.json`), "utf8")) as Record<string, unknown>;
    const status = LANE[String(l["status"])];
    const at = Number(l["lastActivityAt"]);
    if (!status || !Number.isFinite(at)) return null;
    const when = new Date(at).toISOString();
    return { at: when > since ? when : since, status, by: "lane", note: key };
  } catch {
    return null;
  }
}

type Runs = { starts: { agent: string; at: string }[]; ends: Map<string, { at: string; ok: boolean }> };

function runsOf(home: string): Runs {
  const ends = new Map<string, { at: string; ok: boolean }>();
  for (const e of lines(join(home, "delegations.jsonl")))
    ends.set(`${String(e["at"])}|${String(e["agent"])}`, {
      at: typeof e["endedAt"] === "string" ? e["endedAt"] : String(e["at"]),
      ok: e["outcome"] === "ok",
    });
  const starts = lines(join(home, "delegate-runs.jsonl")).flatMap((r) =>
    typeof r["agent"] === "string" && typeof r["at"] === "string" ? [{ agent: r["agent"], at: r["at"] }] : [],
  );
  return { starts, ends };
}

/** The bot's delegations started from `since` until `until` (the next line naming that bot, or the lead closing it). */
function botSteps(runs: Runs, bot: string, since: string, until: string): Step[] {
  const [agent, pin] = bot.split("@");
  const mine = runs.starts.filter((r) => r.agent === agent && (pin ? r.at === pin : r.at >= since && r.at < until));
  if (mine.length === 0) return [];
  const ended = mine.flatMap((r) => runs.ends.get(`${r.at}|${r.agent}`) ?? []);
  const first: Step = { at: mine[0]!.at, status: "working", by: "bot", note: `${agent} 위임 ${mine.length}건` };
  if (ended.length < mine.length) return [first];
  const failed = ended.filter((e) => !e.ok).length;
  const last = ended
    .map((e) => e.at)
    .sort()
    .at(-1)!;
  return [first, { at: last, status: "done", by: "bot", note: failed ? `실패 ${failed}건` : "위임 끝" }];
}

/** Every entry, the newest said first, its path merged with its lane's or bot's steps and its status the last step's. */
export function ledgerView(home: string): Entry[] {
  const runs = runsOf(home);
  const all = readLedger(home);
  const agentOf = (e: Entry): string | undefined => e.bot?.split("@")[0];
  const untilOf = (e: Entry): string =>
    [...all.filter((x) => x.at > e.at && agentOf(x) === agentOf(e)).map((x) => x.at), "9999"].sort()[0]!;
  return all.map((e) => {
    // A line the lead closed last stays closed: a lane touches lastActivityAt on every duty pass while it works.
    const last = e.path.at(-1);
    const closedAt = last && (last.status === "done" || last.status === "dropped") ? last.at : "9999";
    const lane = e.lane ? laneStep(home, e.lane, e.at) : null;
    const auto = [...(lane ? [lane] : []), ...(e.bot ? botSteps(runs, e.bot, e.at, untilOf(e)) : [])].filter(
      (s) => s.at <= closedAt,
    );
    if (auto.length === 0) return e;
    const path = [...e.path, ...auto].sort((a, b) => a.at.localeCompare(b.at));
    return { ...e, path, status: path.at(-1)!.status };
  });
}
