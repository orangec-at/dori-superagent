// Idle bots and their next task (autopilot.ts, docs/autopilot.md): what goes first, and what the lead is told when an
// idle bot has nothing left to hand out.
import { join } from "node:path";
import type { Launch } from "./autopilot.ts";
import { delegateText, STALL_HOURS } from "./autopilot-stall.ts";
import {
  botActivity,
  delegateRuns,
  readAssignments,
  readState,
  recordAssignment,
  writeJson,
} from "./autopilot-store.ts";
import { firstLines, heldKeys, pausedBots } from "./autopilot-waits.ts";
import type { Deps } from "./harness.ts";
import { projectsDir, type Roadmap, type RoadmapTask } from "./roadmap.ts";
import { KEY_RE } from "./store-types.ts";

const HOUR = 3_600_000;

/**
 * The lead's line for an idle bot with nothing left to hand out, naming the roadmaps it works on (or projects/*.md), or
 * undefined when that bot was already reported within STALL_HOURS. Records the report in `reportedAt`.
 */
export function noWorkReport(
  home: string,
  roadmaps: readonly Roadmap[],
  bot: string,
  idle: string,
  now: number,
  reportedAt: Record<string, number>,
): string | undefined {
  const last = reportedAt[bot];
  if (last !== undefined && now - last < STALL_HOURS * 3_600_000) return undefined;
  reportedAt[bot] = now;
  const own = roadmaps.filter((r) => r.owners.includes(bot) || r.tasks.some((t) => t.bot === bot)).map((r) => r.file);
  const files = own.length ? own.join(", ") : join(projectsDir(home), "*.md");
  return `[REPORT autopilot] ${bot} 유휴 ${idle}: 맡길 일 없음 → ${files}에 추가해 주세요`;
}

/**
 * One task per bot that is neither running a delegation nor resting on a limit. First a line its limit reset freed
 * (at once) or a line whose blocking ask was answered (once idle `idleMs`); otherwise, once idle, the first open task
 * of the first project (by name) that names it or lists it as owner. A bot waiting only on a person's answer is idle
 * like any other: its blocked line is held, so it gets another. An idle bot with nothing to hand out is reported to
 * the lead (`reports`) at most once per STALL_HOURS.
 */
export function assignIdle(
  d: Deps,
  roadmaps: readonly Roadmap[],
  launch: Launch,
  names: readonly string[],
  idleMs: number,
): { assigned: string[]; reports: string[] } {
  const home = d.store.root;
  const now = d.now();
  const reportedAt = { ...readState(home).idleReportedAt };
  const reports: string[] = [];
  const activity = botActivity(delegateRuns(home), now);
  const list = readAssignments(home);
  const held = heldKeys(home, roadmaps, list, now, names);
  const paused = pausedBots(list, now);
  const firsts = firstLines(home, roadmaps, list, now, names);
  const handed = new Set<string>();
  const lastHanded = new Map<string, number>();
  for (const a of list)
    if (a.bot !== undefined && a.kind === "delegate") lastHanded.set(a.bot, Math.max(lastHanded.get(a.bot) ?? 0, a.at));
  const out: string[] = [];
  for (const bot of names) {
    if (activity.get(bot)?.busy || paused.has(bot)) continue;
    const since = Math.max(activity.get(bot)?.lastAt ?? 0, lastHanded.get(bot) ?? 0);
    const idle = now - since >= idleMs;
    const idleFor = since === 0 ? "기록 없음" : `${Math.floor((now - since) / HOUR)}시간`;
    const first = firsts.find(
      (f) => f.bot === bot && (f.reason === "resume" || idle) && !handed.has(`${f.r.project}:${f.t.id}`),
    );
    const next = first ?? (idle ? openTask(roadmaps, bot, held) : undefined);
    if (next === undefined) {
      const report = idle ? noWorkReport(home, roadmaps, bot, idleFor, now, reportedAt) : undefined;
      if (report !== undefined) reports.push(report);
      continue;
    }
    const { r, t } = next;
    const mission = `autopilot-${r.project}`;
    const text = first ? `${delegateText(r, t)}\n\n${first.note}` : delegateText(r, t);
    launch(bot, text, KEY_RE.test(mission) ? mission : undefined);
    const reason = first?.reason ?? "idle";
    recordAssignment(home, { at: now, project: r.project, task: t.id, text: t.text, reason, kind: "delegate", bot });
    held.add(`${r.project}:${t.id}`);
    handed.add(`${r.project}:${t.id}`);
    const why = reason === "answered" ? "답 받음" : reason === "resume" ? "한도 풀림" : `유휴(${idleFor})`;
    out.push(`${bot} ${why} -> ${r.project}: ${t.text}`);
    delete reportedAt[bot];
  }
  writeJson(home, "state.json", { ...readState(home), idleReportedAt: reportedAt });
  return { assigned: out, reports };
}

/** The first open, unheld delegate task in project order that names `bot` or, naming nobody, lists it as owner. */
function openTask(
  roadmaps: readonly Roadmap[],
  bot: string,
  held: ReadonlySet<string>,
): { r: Roadmap; t: RoadmapTask } | undefined {
  for (const r of roadmaps) {
    const t = r.tasks.find(
      (x) =>
        !x.done &&
        x.blocked === undefined &&
        x.kind === "delegate" &&
        !held.has(`${r.project}:${x.id}`) &&
        (x.bot === bot || (x.bot === undefined && r.owners.includes(bot))),
    );
    if (t !== undefined) return { r, t };
  }
  return undefined;
}
