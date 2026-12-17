import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { kstDay } from "./board-ideas.ts";

/**
 * DORI_HOME/plan/board.json, the 계획 tab: one row per project, its order the priority (the first is 1위), and per
 * project and KST day a block of 1 (잠깐), 2 (반나절) or 4 (딥워크). Each project has one 끝 날짜 (`end`), shared with
 * the 끝그림 문서 by meaning only. A missing file is the seven starting projects with no blocks.
 * Every write reads, changes and replaces the whole file in one synchronous step, so two writes never interleave.
 */
export type Level = 1 | 2 | 4;
export type PlanProject = { id: string; name: string; color: string; end?: string };
/** `cells` keys are `<project id>:<YYYY-MM-DD>`. */
export type Plan = { projects: PlanProject[]; cells: Record<string, Level> };

/** The block plan mock's colors, in its order; the last is its legend grey. */
export const PALETTE = ["#2563eb", "#7c3aed", "#ea580c", "#059669", "#db2777", "#64748b", "#94a3b8"] as const;
const SEED = ["글쓰기", "재일 앱", "쿠파스", "드로우하타", "요가원", "도리 시스템", "토스 게임"];
/** The next level a tap gives: 0 → 1 → 2 → 4 → 0. */
export const NEXT: Record<number, Level | 0> = { 0: 1, 1: 2, 2: 4, 4: 0 };
/** A day holds 4 blocks; more is 넘침. */
export const DAY_MAX = 4;
const NAME_MAX = 40;
const PROJECTS_MAX = 30;
const ID = /^[0-9a-f]{8}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const COLORS = new Set<string>(PALETTE);

type Out = {
  reject: (code: string, why: string, status: number) => Response;
  log: (line: string) => void;
  headers: Record<string, string>;
};

const path = (home: string): string => join(home, "plan", "board.json");
const str = (v: unknown): v is string => typeof v === "string";
const dayOk = (d: string): boolean =>
  DAY.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

const seed = (): Plan => ({
  projects: SEED.map((name, i) => ({ id: (0x1217_0000 + i).toString(16), name, color: PALETTE[i] ?? PALETTE[6] })),
  cells: {},
});

function projectOf(v: unknown): PlanProject | null {
  if (typeof v !== "object" || v === null) return null;
  const { id, name, color, end } = v as Record<string, unknown>;
  if (!str(id) || !ID.test(id) || !str(name) || !name || !str(color) || !COLORS.has(color)) return null;
  return { id, name, color, ...(str(end) && dayOk(end) ? { end } : {}) };
}

/** The plan; a project or block of another shape is left out, a missing or broken file is the starting plan. */
export function readPlan(home: string): Plan {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path(home), "utf8"));
  } catch {
    return seed();
  }
  const { projects, cells } = (raw ?? {}) as { projects?: unknown; cells?: unknown };
  const list = Array.isArray(projects) ? projects.flatMap((p) => projectOf(p) ?? []) : [];
  const ids = new Set(list.map((p) => p.id));
  const kept: Record<string, Level> = {};
  for (const [k, n] of Object.entries(typeof cells === "object" && cells !== null ? cells : {})) {
    const [id = "", d = ""] = k.split(":");
    if (ids.has(id) && dayOk(d) && (n === 1 || n === 2 || n === 4)) kept[k] = n;
  }
  return { projects: list, cells: kept };
}

function writePlan(home: string, plan: Plan): void {
  mkdirSync(join(home, "plan"), { recursive: true });
  writeFileSync(`${path(home)}.tmp`, JSON.stringify(plan, null, 1));
  renameSync(`${path(home)}.tmp`, path(home));
}

/** The week a `p` or `w` names, kept within ten years of today so its days stay valid dates. */
export const weekOf = (v: string | null): number => Math.max(-520, Math.min(520, Number.parseInt(v ?? "0", 10) || 0));

/** The seven KST days of week `week` (0: starting today), as YYYY-MM-DD. */
export const weekDays = (now: number, week: number): string[] =>
  Array.from({ length: 7 }, (_, i) => kstDay(now + (week * 7 + i) * 86_400_000));

/** Each day's block total over every project. */
export const dayTotals = (plan: Plan, days: string[]): number[] =>
  days.map((d) => plan.projects.reduce((n, p) => n + (plan.cells[`${p.id}:${d}`] ?? 0), 0));

const oneLine = (v: string): string => v.replace(/\s+/g, " ").trim();

/**
 * POST /plan, reached only after the board's writer, origin and CSRF checks passed (the same as /ideas).
 * `cycle` steps one day's block of a project to the next level; `move` puts a project at row `to` (0: 1위);
 * `edit` renames, recolors and sets or clears (empty) its 끝 날짜; `add` appends a project; `remove` drops one with its
 * blocks. `w` (the week shown) only shapes where the answer sends the page back.
 */
export function planPost(home: string, form: URLSearchParams, o: Out): Response {
  const action = form.get("action") ?? "";
  const plan = readPlan(home);
  const w = weekOf(form.get("w"));
  const back = (): Response =>
    new Response(null, { status: 303, headers: { location: `/?tab=plan${w ? `&p=${w}` : ""}`, ...o.headers } });
  const name = oneLine(form.get("name") ?? "");
  const color = form.get("color") ?? "";
  const named = (): Response | null =>
    !name
      ? o.reject("name", "write the project name", 400)
      : name.length > NAME_MAX
        ? o.reject("length", `name longer than ${NAME_MAX} characters`, 413)
        : !COLORS.has(color)
          ? o.reject("color", "unknown color", 400)
          : null;
  if (action === "add") {
    const bad = named();
    if (bad) return bad;
    if (plan.projects.length >= PROJECTS_MAX)
      return o.reject("full", `the plan holds at most ${PROJECTS_MAX} projects`, 409);
    const id = randomBytes(4).toString("hex");
    writePlan(home, { ...plan, projects: [...plan.projects, { id, name, color }] });
    o.log(`BOARD_PLAN add ${id}`);
    return back();
  }
  const id = form.get("id") ?? "";
  const at = plan.projects.findIndex((p) => p.id === id);
  const project = plan.projects[at];
  if (!project) return o.reject("project", "unknown project", 404);
  if (action === "cycle") {
    const d = form.get("day") ?? "";
    if (!dayOk(d)) return o.reject("day", "day must be YYYY-MM-DD", 400);
    const key = `${id}:${d}`;
    const next = NEXT[plan.cells[key] ?? 0] ?? 0;
    const { [key]: _old, ...cells } = plan.cells;
    writePlan(home, { ...plan, cells: next ? { ...cells, [key]: next } : cells });
    o.log(`BOARD_PLAN cycle ${id} ${d} ${next}`);
    return back();
  }
  if (action === "move") {
    const to = Number(form.get("to"));
    if (!Number.isInteger(to) || to < 0 || to >= plan.projects.length) return o.reject("to", "unknown row", 400);
    const rest = plan.projects.filter((p) => p.id !== id);
    writePlan(home, { ...plan, projects: [...rest.slice(0, to), project, ...rest.slice(to)] });
    o.log(`BOARD_PLAN move ${id} ${to}`);
    return back();
  }
  if (action === "edit") {
    const bad = named();
    if (bad) return bad;
    const end = form.get("end") ?? "";
    if (end && !dayOk(end)) return o.reject("end", "끝 날짜 must be YYYY-MM-DD", 400);
    const { end: _end, ...rest } = project;
    const next = { ...rest, name, color, ...(end ? { end } : {}) };
    writePlan(home, { ...plan, projects: plan.projects.map((p) => (p.id === id ? next : p)) });
    o.log(`BOARD_PLAN edit ${id}`);
    return back();
  }
  if (action !== "remove") return o.reject("action", "unknown plan action", 400);
  const cells = Object.fromEntries(Object.entries(plan.cells).filter(([k]) => !k.startsWith(`${id}:`)));
  writePlan(home, { projects: plan.projects.filter((p) => p.id !== id), cells });
  o.log(`BOARD_PLAN remove ${id}`);
  return back();
}
