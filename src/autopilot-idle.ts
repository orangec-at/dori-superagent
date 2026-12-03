// Idle bots and their next task (autopilot.ts, docs/autopilot.md), and what the lead is told when an idle bot has
// nothing left to hand out.
import { join } from "node:path";
import type { Launch } from "./autopilot.ts";
import { delegateText, STALL_HOURS } from "./autopilot-stall.ts";
import {
  assignmentState,
  botActivity,
  delegateRuns,
  readAssignments,
  readState,
  recordAssignment,
  writeJson,
} from "./autopilot-store.ts";
import type { Deps } from "./harness.ts";
import { projectsDir, type Roadmap } from "./roadmap.ts";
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
 * One task per idle bot: the first open task of the first project (by name) that names it or lists it as owner. An
 * idle bot with nothing to hand out is reported to the lead (`reports`) at most once per STALL_HOURS.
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
  const assigned = assignmentState(readAssignments(home)).held;
  const lastHanded = new Map<string, number>();
  for (const a of readAssignments(home))
    if (a.bot !== undefined && a.kind === "delegate") lastHanded.set(a.bot, Math.max(lastHanded.get(a.bot) ?? 0, a.at));
  const out: string[] = [];
  bots: for (const bot of names) {
    const act = activity.get(bot);
    if (act?.busy) continue;
    const since = Math.max(act?.lastAt ?? 0, lastHanded.get(bot) ?? 0);
    if (now - since < idleMs) continue;
    const idle = since === 0 ? "기록 없음" : `${Math.floor((now - since) / HOUR)}시간`;
    for (const r of roadmaps) {
      const t = r.tasks.find(
        (x) =>
          !x.done &&
          x.blocked === undefined &&
          x.kind === "delegate" &&
          !assigned.has(`${r.project}:${x.id}`) &&
          (x.bot === bot || (x.bot === undefined && r.owners.includes(bot))),
      );
      if (t === undefined) continue;
      const mission = `autopilot-${r.project}`;
      launch(bot, delegateText(r, t), KEY_RE.test(mission) ? mission : undefined);
      recordAssignment(home, {
        at: now,
        project: r.project,
        task: t.id,
        text: t.text,
        reason: "idle",
        kind: "delegate",
        bot,
      });
      assigned.add(`${r.project}:${t.id}`);
      out.push(`${bot} 유휴(${idle}) -> ${r.project}: ${t.text}`);
      delete reportedAt[bot];
      continue bots;
    }
    const report = noWorkReport(home, roadmaps, bot, idle, now, reportedAt);
    if (report !== undefined) reports.push(report);
  }
  writeJson(home, "state.json", { ...readState(home), idleReportedAt: reportedAt });
  return { assigned: out, reports };
}
