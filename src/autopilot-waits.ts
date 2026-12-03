// Roadmap lines and bots that wait instead of failing: a line an open ask blocks (`dori ask --blocks project:task`)
// is held while its bot gets other work, and goes first to that bot once answered; a bot that hit a rate or usage
// limit rests until the reset, then gets that line first again (docs/autopilot.md, "Waiting").
import { type Ask, asks } from "./asks.ts";
import { type Assignment, assignmentKey, assignmentState } from "./autopilot-store.ts";
import { taskBot } from "./autopilot-stall.ts";
import type { Roadmap, RoadmapTask } from "./roadmap.ts";

/** The roadmap line an ask's `blocks` opens with: `<project>:<8 hex task id>`, then anything. */
const REF = /^([^\s:]+):([0-9a-f]{8})(?=\s|$)/;

const blockedKey = (a: Ask): string | undefined => {
  const m = a.blocks === undefined ? null : REF.exec(a.blocks);
  return m ? `${m[1]}:${m[2]}` : undefined;
};
/**
 * When the ask stopped blocking: its first answer or its closing, whichever came first. An answer recorded later on a
 * closed ask (`ask close --answer`, for the counts) does not move it, so it never hands the line out again.
 */
const resolvedAt = (a: Ask): number | undefined => {
  const times = [a.answeredAt, a.status === "closed" ? a.closedAt : undefined].filter((t) => t !== undefined);
  return times.length ? Math.min(...times) : undefined;
};

/** Lines an open, unanswered ask blocks. */
const waitingKeys = (all: readonly Ask[]): Set<string> =>
  new Set(
    all.flatMap((a) => {
      const key = blockedKey(a);
      return key !== undefined && a.status === "open" && resolvedAt(a) === undefined ? [key] : [];
    }),
  );

/**
 * Asks answered since their line was last handed out, with that line's key and newest assignment. Lines another open
 * ask still blocks, completed lines and finally failed ones are left out.
 */
function answered(
  all: readonly Ask[],
  latest: ReadonlyMap<string, Assignment>,
): { ask: Ask; key: string; last?: Assignment }[] {
  const waiting = waitingKeys(all);
  return all.flatMap((ask) => {
    const key = blockedKey(ask);
    const at = resolvedAt(ask);
    if (key === undefined || at === undefined || waiting.has(key)) return [];
    const last = latest.get(key);
    if (last && (last.at >= at || last.kind === "completed" || (last.kind === "release" && last.final))) return [];
    return [{ ask, key, ...(last ? { last } : {}) }];
  });
}

/**
 * Lines held from every ordinary hand-out (another owner's idle turn, a stall): assigned and not released, resting on a
 * limit, blocked by an unanswered ask, or due to go first (`firstLines`) and not handed out yet, so the answer or the
 * resumed work reaches its bot. A line `firstLines` cannot hand out (a `[pr]` line, no bot to take it) is not held
 * once its ask is answered: it goes back to the ordinary hand-outs.
 */
export function heldKeys(
  home: string,
  roadmaps: readonly Roadmap[],
  list: readonly Assignment[],
  now: number,
  bots: readonly string[],
): Set<string> {
  const firsts = firstLines(home, roadmaps, list, now, bots).map((f) =>
    assignmentKey({ project: f.r.project, task: f.t.id }),
  );
  return new Set([...assignmentState(list, now).held, ...waitingKeys(asks(home)), ...firsts]);
}

/** Bots resting on a rate or usage limit: a task's newest line is their rate-limit release, before its resumeAt. */
export function pausedBots(list: readonly Assignment[], now: number): Set<string> {
  const out = new Set<string>();
  for (const a of assignmentState(list, now).latest.values())
    if (a.kind === "release" && a.failure === "ratelimit" && (a.resumeAt ?? 0) > now && a.bot) out.add(a.bot);
  return out;
}

/** A line that goes to `bot` before any other; `note` is added to its delegation text. */
export type FirstLine = {
  readonly r: Roadmap;
  readonly t: RoadmapTask;
  readonly bot: string;
  readonly reason: "answered" | "resume";
  readonly note: string;
};

/**
 * Lines that go first: a delegation whose limit was reset (`resume`, handed out without waiting for idle hours), then
 * lines whose blocking ask was answered after their last hand-out (`answered`), to the bot that had it, or the line's
 * own bot when that one is no longer among `bots`. Done, person-only, `[pr]`, completed and finally failed lines never
 * come back this way, and neither does a line another open ask still blocks.
 */
export function firstLines(
  home: string,
  roadmaps: readonly Roadmap[],
  list: readonly Assignment[],
  now: number,
  bots: readonly string[],
): FirstLine[] {
  const { latest } = assignmentState(list, now);
  const all = asks(home);
  const waiting = waitingKeys(all);
  const open = (key: string): { r: Roadmap; t: RoadmapTask } | undefined => {
    for (const r of roadmaps) {
      const t = r.tasks.find((x) => assignmentKey({ project: r.project, task: x.id }) === key);
      if (t && !t.done && t.blocked === undefined && t.kind === "delegate") return { r, t };
    }
    return undefined;
  };
  const known = (b: string | undefined): string | undefined => (b !== undefined && bots.includes(b) ? b : undefined);
  const botFor = (line: { r: Roadmap; t: RoadmapTask }, had: string | undefined): string | undefined =>
    known(had) ?? known(taskBot(line.r, line.t));
  const out: FirstLine[] = [];
  for (const [key, a] of latest) {
    const line = open(key);
    const reset = a.kind === "release" && a.failure === "ratelimit" && !a.final && a.resumeAt !== undefined;
    const bot = line && reset && a.resumeAt! <= now && !waiting.has(key) ? botFor(line, a.bot) : undefined;
    if (line && bot) out.push({ ...line, bot, reason: "resume", note: "사용 한도가 풀려 다시 맡김." });
  }
  // One line per key, carrying every answer that unblocked it: a bot handed only the first would guess the rest.
  const byKey = new Map<string, { asks: Ask[]; last?: Assignment }>();
  for (const { ask, key, last } of answered(all, latest))
    byKey.set(key, { asks: [...(byKey.get(key)?.asks ?? []), ask], ...(last ? { last } : {}) });
  for (const [key, { asks: done, last }] of byKey) {
    const line = open(key);
    const bot = line === undefined ? undefined : botFor(line, last?.bot);
    if (line === undefined || bot === undefined) continue;
    const told = done.map((ask) => {
      const chosen = ask.options.find((o) => o.key === ask.answer)?.text;
      return ask.answer === undefined
        ? `질문 ${ask.id}가 닫혔다.`
        : `질문 ${ask.id}의 답: ${ask.answer}${chosen ? ` (${chosen})` : ""}.`;
    });
    out.push({ ...line, bot, reason: "answered", note: `${told.join(" ")} 이 답대로 막혔던 이 일을 이어서 해.` });
  }
  return out;
}
