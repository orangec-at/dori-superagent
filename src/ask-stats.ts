// `dori ask stats`: how many asks wait and for how long, and how often the recommended option is the one chosen.
import type { Ask } from "./asks.ts";

const DAY = 86_400_000;
const AGES = [
  ["<1d", 0, 1],
  ["1-3d", 1, 3],
  ["3-7d", 3, 7],
  ["7d+", 7, Number.POSITIVE_INFINITY],
] as const;

export type AskStats = {
  readonly open: number;
  readonly ages: Record<(typeof AGES)[number][0], number>;
  readonly oldestDays?: number;
  /** Asks with an answer recorded, open or closed. */
  readonly answered: number;
  /** Of those, the ones that had a recommendation, and the ones whose answer was it. */
  readonly recommended: number;
  readonly adopted: number;
  /** Closed asks with no answer recorded (closed before answers were kept, or closed without --answer). */
  readonly unrecorded: number;
};

export function askStats(all: readonly Ask[], now: number): AskStats {
  const open = all.filter((a) => a.status === "open");
  const days = open.map((a) => (now - a.createdAt) / DAY);
  const ages = Object.fromEntries(
    AGES.map(([name, from, to]) => [name, days.filter((d) => d >= from && d < to).length]),
  ) as AskStats["ages"];
  const answered = all.filter((a) => a.answer !== undefined);
  const recommended = answered.filter((a) => a.recommend !== undefined);
  return {
    open: open.length,
    ages,
    ...(days.length ? { oldestDays: Math.max(...days) } : {}),
    answered: answered.length,
    recommended: recommended.length,
    adopted: recommended.filter((a) => a.answer === a.recommend).length,
    unrecorded: all.filter((a) => a.status === "closed" && a.answer === undefined).length,
  };
}

/** Two lines: `ASK_OPEN ...` and `ASK_ADOPTION ...` (rate n/a until an answered ask had a recommendation). */
export function askStatsLines(s: AskStats): string[] {
  const ages = Object.entries(s.ages)
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");
  const oldest = s.oldestDays === undefined ? "-" : `${s.oldestDays.toFixed(1)}d`;
  const rate = s.recommended ? `${Math.round((s.adopted / s.recommended) * 100)}%` : "n/a";
  return [
    `ASK_OPEN open=${s.open} ${ages} oldest=${oldest}`,
    `ASK_ADOPTION answered=${s.answered} recommended=${s.recommended} adopted=${s.adopted} rate=${rate} unrecorded=${s.unrecorded}`,
  ];
}
