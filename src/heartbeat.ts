import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** When a repeating loop last finished a pass, and which process it was (see docs/watchdog.md). */
export type Heartbeat = { readonly at: string; readonly pid: number };

export const heartbeatPath = (root: string, name: string): string => join(root, "state", "heartbeat", `${name}.json`);

/**
 * Written after every pass of the duty and hourly loops. Written whole and renamed into place, so the watchdog never
 * reads half a file. A failed write is reported and the loop goes on: a missing heartbeat is the watchdog's to notice.
 */
export function beat(root: string, name: string, now: number, pid: number = process.pid): void {
  const path = heartbeatPath(root, name);
  const tmp = `${path}.${pid}.tmp`;
  try {
    mkdirSync(join(root, "state", "heartbeat"), { recursive: true });
    writeFileSync(tmp, `${JSON.stringify({ at: new Date(now).toISOString(), pid } satisfies Heartbeat)}\n`);
    renameSync(tmp, path);
  } catch (e) {
    process.stderr.write(`dori: heartbeat ${path} not written (${e instanceof Error ? e.message : String(e)})\n`);
  }
}

/** The last heartbeat, or undefined when there is none or it cannot be read (the watchdog reports both alike). */
export function readBeat(root: string, name: string): Heartbeat | undefined {
  const path = heartbeatPath(root, name);
  if (!existsSync(path)) return undefined;
  try {
    const b = JSON.parse(readFileSync(path, "utf8")) as Partial<Heartbeat>;
    return typeof b.at === "string" && !Number.isNaN(Date.parse(b.at)) && Number.isInteger(b.pid)
      ? { at: b.at, pid: b.pid as number }
      : undefined;
  } catch {
    return undefined;
  }
}
