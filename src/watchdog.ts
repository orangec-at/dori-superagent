import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Deps } from "./harness.ts";
import { readBeat } from "./heartbeat.ts";
import { ConfigError, readConfig } from "./hooks.ts";
import { flushInbox, tellLead } from "./inbox.ts";
import { refText } from "./refs.ts";
import { realProcs } from "./self-update-restart.ts";
import type { Role } from "./store-types.ts";

/** Minutes a loop may go without a heartbeat before the watchdog tells the lead; `false` stops watching it. */
export type WatchdogLimits = Readonly<Record<string, number | false>>;

export const WATCHDOG_DEFAULTS: WatchdogLimits = { duty: 5, loop: 120 };

const ROLE_OF: Readonly<Record<string, Role>> = { duty: "duty-loop", loop: "hourly-loop" };

/** `watchdog.limits` in config.json over the defaults; a name the defaults lack is watched too. */
export function loadWatchdog(root: string): WatchdogLimits {
  const config = readConfig(root);
  const raw: unknown = config === undefined ? undefined : Reflect.get(config, "watchdog");
  if (raw === undefined) return WATCHDOG_DEFAULTS;
  const limits: unknown = typeof raw === "object" && raw !== null ? Reflect.get(raw, "limits") : undefined;
  if (typeof limits !== "object" || limits === null || Array.isArray(limits))
    throw new ConfigError('config.json: watchdog must be { "limits": { "<loop>": minutes | false } }');
  for (const [name, v] of Object.entries(limits))
    if (v !== false && !(typeof v === "number" && Number.isFinite(v) && v > 0))
      throw new ConfigError(`config.json: watchdog.limits.${name} must be a positive number of minutes or false`);
  return { ...WATCHDOG_DEFAULTS, ...(limits as WatchdogLimits) };
}

/** Per loop, the stall the lead was already told of: the heartbeat time it stopped at, or `missing`. */
const toldPath = (root: string): string => join(root, "state", "watchdog.json");

const readTold = (root: string): Record<string, string> => {
  try {
    return existsSync(toldPath(root))
      ? (JSON.parse(readFileSync(toldPath(root), "utf8")) as Record<string, string>)
      : {};
  } catch {
    return {};
  }
};

const minutes = (ms: number): number => Math.floor(ms / 60_000);

/**
 * One watchdog run (docs/watchdog.md): every watched loop whose last heartbeat is older than its limit, or which has
 * none, is told to the lead in one `[WATCHDOG]` message, once per stall; a loop that beats again is forgotten, so its
 * next stall is told again. While the duty loop is stalled nobody else flushes the lead's inbox, so the run does.
 * Returns one line per loop.
 */
export async function watchdogTick(d: Deps, alive: (pid: number) => boolean = realProcs.alive): Promise<string[]> {
  const root = d.store.root;
  const now = d.now();
  const told = readTold(root);
  const stalled: Record<string, string> = {};
  const lines: string[] = [];
  const alerts: string[] = [];
  for (const [name, limit] of Object.entries(loadWatchdog(root))) {
    if (limit === false) continue;
    const b = readBeat(root, name);
    const age = b === undefined ? undefined : now - Date.parse(b.at);
    if (age !== undefined && age <= limit * 60_000) {
      lines.push(`WATCHDOG_OK ${name} ${minutes(age)}m`);
      continue;
    }
    stalled[name] = b?.at ?? "missing";
    if (told[name] === stalled[name]) {
      lines.push(`WATCHDOG_TOLD ${name} stalled since ${stalled[name]}`);
      continue;
    }
    const role = ROLE_OF[name];
    const ref = role === undefined ? undefined : d.store.roles()[role];
    const where = ref === undefined ? name : `${name}(${refText(ref)})`;
    const alert =
      b === undefined || age === undefined
        ? `${where}: heartbeat 가 없다(state/heartbeat/${name}.json). 돌지 않거나 heartbeat 를 쓰기 전 코드로 돈다`
        : `${where}: 마지막 바퀴 ${b.at}(${minutes(age)}분 전, 기준 ${limit}분), pid ${b.pid} ${alive(b.pid) ? "살아 있음(멈춰 있음)" : "없음(죽음)"}`;
    alerts.push(alert);
    lines.push(`WATCHDOG_ALERT ${alert}`);
  }
  let delivered = alerts.length === 0;
  if (alerts.length > 0) {
    try {
      delivered = (await tellLead(d, `[WATCHDOG] 멈춘 감시 반복:\n${alerts.join("\n")}`, "watchdog")) !== undefined;
    } catch (e) {
      // An uncertain delivery is recorded on the queued message; telling it again would only repeat it.
      delivered = true;
      lines.push(`WATCHDOG_DELIVERY ${e instanceof Error ? e.message : String(e)}`);
    }
  } else if (stalled["duty"] !== undefined) {
    const lead = d.store.roles().lead;
    if (lead !== undefined)
      await flushInbox(d, lead).catch((e: unknown) =>
        lines.push(`WATCHDOG_FLUSH ${e instanceof Error ? e.message : String(e)}`),
      );
  }
  // Without a registered lead nothing was told: the next run tries again.
  const keep = delivered ? stalled : Object.fromEntries(Object.entries(told).filter(([n]) => n in stalled));
  mkdirSync(dirname(toldPath(root)), { recursive: true });
  writeFileSync(toldPath(root), `${JSON.stringify(keep, null, 2)}\n`);
  return lines;
}
