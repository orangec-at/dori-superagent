import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { need, one, textOf, USAGE, type Args } from "./cli-args.ts";
import { HANDOFF_FORM, parseHandoff, type Watch } from "./handoff-form.ts";
import type { Deps } from "./harness.ts";
import { Refusal } from "./refusal.ts";
import { realProcs } from "./self-update-restart.ts";
import { KEY_RE } from "./store-types.ts";
import { loadTimers } from "./timers.ts";
import { watchdogTick } from "./watchdog.ts";

/** How long an `http` watch waits for its answer before it counts as DEAD. */
const HTTP_WATCH_TIMEOUT_MS = 5_000;
/** The status an address answered, or why it gave none (no answer in time, a refused connection). */
export type HttpStatus = (url: string) => Promise<number | string>;

/** One GET with fetch (no curl): a redirect is its own status rather than followed, and the body is dropped. */
export const fetchStatus =
  (timeoutMs = HTTP_WATCH_TIMEOUT_MS): HttpStatus =>
  async (url) => {
    try {
      const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
      await res.body?.cancel();
      return res.status;
    } catch (e) {
      if (e instanceof Error && e.name === "TimeoutError") return `no answer in ${timeoutMs / 1000}s`;
      return e instanceof Error ? e.message : String(e);
    }
  };

export const laneHandoffPath = (root: string, key: string): string => join(root, "handoff", "lanes", `${key}.md`);

async function watchAlive(
  d: Deps,
  w: Watch,
  alive: (pid: number) => boolean,
  httpStatus: HttpStatus,
): Promise<[boolean, string]> {
  if (w.kind === "pid") return [alive(w.pid!), `pid ${w.pid}`];
  if (w.kind === "http") {
    const s = await httpStatus(w.url!);
    return [s === 200, `http ${w.url}: ${s}`];
  }
  if (w.kind === "unit") {
    const r = await d.exec("systemctl", ["--user", "is-active", w.unit!]);
    return [r.code === 0, `unit ${w.unit}: ${r.stdout.trim() || r.stderr.trim() || `exit ${r.code}`}`];
  }
  const t = loadTimers(d.store.root).find((x) => x.id === w.id);
  return [t?.status === "pending", `dori timer ${w.id}: ${t?.status ?? "none"}`];
}

/**
 * `dori handoff check FILE`: HANDOFF_BAD per problem with the form, then ALIVE or DEAD per watch in its json block, so
 * a new lead or lane sees what stopped before it takes up new work. 0 only when the form holds and every watch lives.
 */
async function checkHandoff(
  d: Deps,
  file: string,
  alive: (pid: number) => boolean,
  httpStatus: HttpStatus,
): Promise<number> {
  if (!existsSync(file)) throw new Refusal(`no handoff at ${file}`);
  const { data, problems } = parseHandoff(readFileSync(file, "utf8"));
  for (const p of problems) console.log(`HANDOFF_BAD ${p}`);
  let dead = 0;
  for (const w of data?.watches ?? []) {
    const [ok, seen] = await watchAlive(d, w, alive, httpStatus);
    if (!ok) dead++;
    console.log(ok ? `ALIVE ${w.name} (${seen})` : `DEAD ${w.name} (${seen}); check: ${w.check}`);
  }
  for (const [i, n] of (data?.next ?? []).entries()) console.log(`NEXT ${i + 1} ${n}`);
  if (problems.length === 0) console.log(`HANDOFF_OK ${data!.watches.length} watch(es), ${dead} dead`);
  return problems.length === 0 && dead === 0 ? 0 : 1;
}

export async function runHandoff(
  d: Deps,
  a: Args,
  x: string | undefined,
  alive: (pid: number) => boolean = realProcs.alive,
  httpStatus: HttpStatus = fetchStatus(),
): Promise<number> {
  if (x === "form") {
    console.log(HANDOFF_FORM);
    return 0;
  }
  if (x === "check") return checkHandoff(d, need(a.pos[2], "handoff file"), alive, httpStatus);
  if (x === "save") {
    const key = need(a.pos[2], "lane key");
    if (!KEY_RE.test(key)) throw new Refusal(`${key} is not a lane key`);
    const file = one(a, "file");
    const text = file === undefined ? await textOf(a) : readFileSync(file, "utf8");
    const { problems } = parseHandoff(text);
    if (problems.length > 0)
      throw new Refusal(`not saved, the handoff form does not hold (dori handoff form):\n${problems.join("\n")}`);
    const path = laneHandoffPath(d.store.root, key);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text.endsWith("\n") ? text : `${text}\n`);
    console.log(`HANDOFF_SAVED ${path}`);
    return 0;
  }
  throw new Refusal(`unknown handoff command ${x}\n\n${USAGE}`);
}

export async function runWatchdog(
  d: Deps,
  x: string | undefined,
  alive: (pid: number) => boolean = realProcs.alive,
): Promise<number> {
  if (x !== undefined) throw new Refusal(`unknown watchdog command ${x}\n\n${USAGE}`);
  for (const line of await watchdogTick(d, alive)) console.log(line);
  return 0;
}
