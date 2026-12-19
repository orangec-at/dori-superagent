import { machineFacts, machinesStale } from "./board-machines-html.ts";
import { ownerCounts, readTimelines, type Timeline } from "./board-timeline.ts";
import { ledgerView } from "./ledger-auto.ts";
import { type Entry, STATUSES } from "./ledger.ts";
import { readMachines } from "./machines-collect.ts";

/**
 * The /app reads of the 기록 and 돌아가는 것 tabs that only show files (docs/design/board-app.md 3-1): each answer is
 * the fields its screen draws, picked by name, never the stored object.
 */

const entryOf = (e: Entry): object => ({
  id: e.id,
  at: e.at,
  said: e.said,
  to: e.to,
  status: e.status,
  result: e.result,
  links: e.links,
  ...(e.lane ? { lane: e.lane } : {}),
  ...(e.bot ? { bot: e.bot } : {}),
  rev: e.rev,
  path: e.path.map((p) => ({ at: p.at, status: p.status, by: p.by, ...(p.note ? { note: p.note } : {}) })),
});

const timelineOf = (t: Timeline): object => ({
  project: t.project,
  title: t.title,
  updatedAt: t.updatedAt,
  stages: t.stages,
  note: t.note,
  dropped: t.dropped,
  owners: ownerCounts(t),
  items: t.items.map((i) => ({
    id: i.id,
    name: i.name,
    stage: i.stage,
    state: i.state,
    size: i.size,
    next: i.next,
    owner: i.owner,
    target: i.target,
    link: i.link,
  })),
});

/** `/api/v1/<tab>` for 장부, 머신 and 일정; null for any other path. */
export function tabApi(home: string, path: string, now: number): object | null {
  if (path === "/api/v1/ledger") return { statuses: STATUSES, entries: ledgerView(home).map(entryOf) };
  if (path === "/api/v1/machines") {
    const f = readMachines(home);
    return f
      ? { at: f.at, stale: machinesStale(f, now), machines: f.machines.map((m) => machineFacts(m, now)) }
      : { at: null, stale: null, machines: [] };
  }
  if (path === "/api/v1/timeline") return { timelines: readTimelines(home).map(timelineOf) };
  return null;
}
