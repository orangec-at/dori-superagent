// The autopilot, run on each duty pass: a bot idle for hours gets the next task of a project it owns, and a project
// silent for a day is reported to the lead and handed its next task. Every hand-out is recorded, and status.json
// shows the whole picture to the board. See docs/autopilot.md.
import { type ChildProcess, spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { loadAgents } from "./agents.ts";
import { checkOutcomes } from "./autopilot-outcomes.ts";
import {
  assignmentState,
  autopilotDir,
  autopilotStopped,
  botActivity,
  delegateRuns,
  readAssignments,
  readState,
  writeJson,
} from "./autopilot-store.ts";
import { assignIdle } from "./autopilot-idle.ts";
import { handOut, lastActivity, nextTask, STALL_HOURS, taskBot } from "./autopilot-stall.ts";
import { heldKeys, pausedBots } from "./autopilot-waits.ts";
import { CLI, type Deps } from "./harness.ts";
import { tellLead } from "./inbox.ts";
import { loadRoadmaps, type Roadmap } from "./roadmap.ts";

const HOUR = 3_600_000;
export const IDLE_CHECK_MS = 10 * 60_000;
export const STALL_CHECK_MS = HOUR;
const DELEGATE_TIMEOUT_S = 1800;

/** How long a bot may sit idle before it is handed work: DORI_IDLE_HOURS, default 2. */
export const idleHours = (): number => {
  const v = Number(process.env["DORI_IDLE_HOURS"]);
  return Number.isFinite(v) && v > 0 ? v : 2;
};

/**
 * Quiet hours in Korea, from DORI_QUIET_HOURS: unset, "", "off" or "none" means none (the default: 24 hours a day);
 * "A-B" means A:00 to B:00 KST, wrapping past midnight when A > B ("22-6"). Any other value falls back to "1-8".
 */
export const quietHours = (): [number, number] | undefined => {
  const v = (process.env["DORI_QUIET_HOURS"] ?? "").trim().toLowerCase();
  if (v === "" || v === "off" || v === "none") return undefined;
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(v);
  const from = Number(m?.[1]);
  const to = Number(m?.[2]);
  return from <= 23 && to <= 24 && from !== to ? [from, to] : [1, 8];
};

/** Inside the quiet hours nobody is handed work and no stall is reported. */
export const quietHour = (now: number): boolean => {
  const q = quietHours();
  if (!q) return false;
  const h = (new Date(now).getUTCHours() + 9) % 24;
  const [from, to] = q;
  return from < to ? h >= from && h < to : h >= from || h < to;
};

export type Launch = (bot: string, text: string, mission?: string) => void;

/**
 * The fixed closing lines of every autopilot delegation, so a bot's result shows what it checked against the text and
 * where the text read two ways. A person's own `dori delegate --text` never gets them.
 */
export const SELF_CHECK = [
  "끝내기 전에: 산출물 맨 끝에 '작업 확인' 절을 두고, 지시문에 적힌 항목마다 '했음/못 함(이유)' 한 줄씩 적는다.",
  "지시가 두 가지로 읽히면 추측하지 말고 산출물 맨 위 '확인 필요'에 적은 뒤, 더 안전한 쪽으로 진행한다.",
].join("\n");

/** `text` with SELF_CHECK at its end, once. */
export const withSelfCheck = (text: string): string => (text.includes(SELF_CHECK) ? text : `${text}\n\n${SELF_CHECK}`);

/**
 * Starts `dori delegate` as its own process, so a bot's long answer never holds up the duty loop. Its output goes to
 * autopilot/delegate.log; the parent closes its copy of the log right away. `cli`: the dori entry (tests pass a stub).
 */
export function startDelegate(d: Deps, bot: string, text: string, mission?: string, cli = CLI): ChildProcess {
  mkdirSync(autopilotDir(d.store.root), { recursive: true });
  const log = openSync(join(autopilotDir(d.store.root), "delegate.log"), "a");
  const argv = [cli, "delegate", bot, "--text", text, "--timeout", String(DELEGATE_TIMEOUT_S)];
  if (mission !== undefined) argv.push("--mission", mission);
  const env = { ...process.env, DORI_HOME: d.store.root };
  try {
    const child = spawn(process.execPath, argv, { detached: true, stdio: ["ignore", log, log], env });
    child.unref();
    return child;
  } finally {
    closeSync(log);
  }
}

export const spawnDelegate =
  (d: Deps): Launch =>
  (bot, text, mission) => {
    startDelegate(d, bot, text, mission);
  };

const assignedKeys = (home: string, roadmaps: readonly Roadmap[], now: number): Set<string> =>
  heldKeys(home, roadmaps, readAssignments(home), now, botNames(home) ?? []);

/** agents.json's bots but Grok Bots (only a person or the lead calls those); none when unreadable (no hand-outs). */
function botNames(home: string): string[] | undefined {
  try {
    return loadAgents(home).flatMap((a) => (a.grok ? [] : [a.name]));
  } catch {
    return undefined;
  }
}

/** Idle bots get their next task (autopilot-idle.ts); none when agents.json cannot be read. */
function idleHandOuts(
  d: Deps,
  roadmaps: readonly Roadmap[],
  launch: Launch,
): { assigned: string[]; reports: string[] } {
  const names = botNames(d.store.root);
  if (names === undefined) return { assigned: ["agents.json을 읽을 수 없어 유휴 봇 배정을 건너뜀"], reports: [] };
  return assignIdle(d, roadmaps, launch, names, idleHours() * HOUR);
}

async function checkStalls(d: Deps, roadmaps: readonly Roadmap[], launch: Launch): Promise<string[]> {
  const home = d.store.root;
  const now = d.now();
  const state = readState(home);
  const runs = delegateRuns(home);
  const out: string[] = [];
  const handed = readAssignments(home);
  // A bot still running a delegation, or handed one within its timeout (this pass's idle hand-outs included), is busy:
  // the stalled project waits for the next check rather than giving it a second delegation at once.
  const busy = new Set([...botActivity(runs, now)].filter(([, a]) => a.busy).map(([bot]) => bot));
  for (const bot of pausedBots(handed, now)) busy.add(bot);
  for (const [, a] of assignmentState(handed, now).latest)
    if (a.kind === "delegate" && a.bot !== undefined && now - a.at < DELEGATE_TIMEOUT_S * 1000) busy.add(a.bot);
  // A resting project (`- 상태: 쉼`) is never stalled: no report and no stall hand-out.
  const active = roadmaps.filter((r) => !r.rest);
  const acts = await Promise.all(active.map((r) => lastActivity(d, r, runs, handed)));
  for (const [i, r] of active.entries()) {
    const act = acts[i]!;
    state.activity[r.project] = act;
    const reported = state.stallReportedAt[r.project];
    if (now - act.at < STALL_HOURS * HOUR || (reported !== undefined && now - reported < STALL_HOURS * HOUR)) continue;
    const t = nextTask(r, assignedKeys(home, roadmaps, now));
    const bot = t?.kind === "delegate" ? taskBot(r, t) : undefined;
    if (bot !== undefined && busy.has(bot)) continue;
    const before = readAssignments(home).length;
    const made = t === undefined ? undefined : handOut(d, r, t, launch, new Set(botNames(home) ?? []));
    // Only a delegation actually recorded reserves its bot for the rest of this check, not a failure explanation.
    const fresh = readAssignments(home).slice(before);
    if (bot !== undefined && fresh.some((a) => a.kind === "delegate" && a.bot === bot)) busy.add(bot);
    state.stallReportedAt[r.project] = now;
    const hours = Math.floor((now - act.at) / HOUR);
    out.push(
      `[REPORT ${r.project} 정체] ${hours}시간째 활동 없음 (마지막: ${act.source} ${new Date(act.at).toISOString().slice(0, 16)}Z). ` +
        (made ? `자동 생성: ${made}` : `넘길 다음 할 일이 없음: ${r.file}에 추가해 주세요`),
    );
  }
  writeJson(home, "state.json", {
    ...readState(home),
    activity: state.activity,
    stallReportedAt: state.stallReportedAt,
  });
  return out;
}

/** Everything the board shows: roadmaps with each task's hand-out, each bot's idle time, and the newest hand-outs. */
export function autopilotStatus(d: Deps): Record<string, unknown> {
  const home = d.store.root;
  const now = d.now();
  const assignments = readAssignments(home);
  const state = readState(home);
  const handed = assignmentState(assignments, now).latest;
  const activity = botActivity(delegateRuns(home), now);
  return {
    at: new Date(now).toISOString(),
    stopped: autopilotStopped(home),
    idleHours: idleHours(),
    projects: loadRoadmaps(home).map((r) => ({
      ...r,
      tasks: r.tasks.map((t) => ({ ...t, assignment: handed.get(`${r.project}:${t.id}`) })),
      activity: state.activity[r.project],
      stallReportedAt: state.stallReportedAt[r.project],
    })),
    bots: [...activity].map(([name, a]) => ({
      name,
      busy: a.busy,
      lastAt: a.lastAt,
      idleMinutes: Math.floor((now - a.lastAt) / 60_000),
    })),
    assignments: assignments.slice(-100),
  };
}

/** One autopilot pass: idle bots every IDLE_CHECK_MS, stalls every STALL_CHECK_MS, both outside quiet hours. */
export async function autopilotTick(d: Deps, start: Launch = spawnDelegate(d)): Promise<string[]> {
  const launch: Launch = (bot, text, mission) => start(bot, withSelfCheck(text), mission);
  const home = d.store.root;
  const roadmaps = loadRoadmaps(home);
  if (roadmaps.length === 0 || autopilotStopped(home) || quietHour(d.now())) return [];
  const now = d.now();
  const state = readState(home);
  const idleDue = now - (state.idleCheckAt ?? 0) >= IDLE_CHECK_MS;
  const stallDue = now - (state.stallCheckAt ?? 0) >= STALL_CHECK_MS;
  if (!idleDue && !stallDue) return [];
  writeJson(home, "state.json", {
    ...state,
    ...(idleDue ? { idleCheckAt: now } : {}),
    ...(stallDue ? { stallCheckAt: now } : {}),
  });
  const failed = idleDue ? await checkOutcomes(d, roadmaps) : [];
  const { assigned, reports } = idleDue ? idleHandOuts(d, loadRoadmaps(home), launch) : { assigned: [], reports: [] };
  const stalls = stallDue ? await checkStalls(d, loadRoadmaps(home), launch) : [];
  const lines = [
    ...failed,
    ...(assigned.length ? [`[AUTOPILOT] 유휴 봇 배정: ${assigned.join("; ")}`] : []),
    ...reports,
    ...stalls,
  ];
  for (const line of lines) await tellLead(d, line, "duty");
  writeJson(home, "status.json", autopilotStatus(d));
  return lines;
}
