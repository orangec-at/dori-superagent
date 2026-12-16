// Cleanup of what `dori delegate --detach` leaves in DORI_HOME: delegate-texts/<unit>.txt and delegate-logs/<unit>.log.
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { runningDelegations } from "./running-delegations.ts";

/** How long a detached delegation's text and log are kept after they were last written. */
export const DELEGATE_FILE_DAYS = 7;
const DAY_MS = 86_400_000;
const UNIT_FILE_RE = /^dori-delegate-(.+)-(\d+)\.(?:txt|log)$/;

/**
 * Removes the unit text and log files last written more than DELEGATE_FILE_DAYS ago, except those of a delegation still
 * running (a start in delegate-runs.jsonl by the same agent at or after the unit's time with no end and before its
 * `until`). Files not named like a unit (a `--text-file` given by hand lives elsewhere) are never touched. Returns the
 * paths removed.
 */
export function pruneDelegateFiles(home: string, now: number): string[] {
  const cutoff = now - DELEGATE_FILE_DAYS * DAY_MS;
  const running = runningDelegations(home).filter((r) => r.until > now);
  const removed: string[] = [];
  for (const sub of ["delegate-texts", "delegate-logs"]) {
    const dir = join(home, sub);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      const m = UNIT_FILE_RE.exec(name);
      if (m === null) continue;
      const path = join(dir, name);
      if (statSync(path).mtimeMs > cutoff) continue;
      const [agent, unitAt] = [m[1], Number(m[2])];
      if (running.some((r) => r.agent === agent && Date.parse(r.at) >= unitAt)) continue;
      rmSync(path, { force: true });
      removed.push(path);
    }
  }
  return removed;
}
