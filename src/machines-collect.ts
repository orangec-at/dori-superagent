import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type AlertMarks, alertFor } from "./machines-alerts.ts";
import {
  LINUX_SCRIPT,
  MAC_SCRIPT,
  type Machine,
  type MachineKind,
  type MachinesConfig,
  parseLinux,
  parseMac,
  type Reading,
} from "./machines.ts";
import { linuxSpec, macSpec, type Spec } from "./machines-spec.ts";
import type { Exec, ExecResult } from "./runtime/exec.ts";

/**
 * One computer as the last collection saw it: `seenAt` the last time it answered, `misses` unanswered runs in a row,
 * `spec` the hardware last read (kept while it is unseen), `specNote` board.json's hand-written `spec`.
 */
export type MachineState = {
  name: string;
  kind: MachineKind;
  battery: boolean;
  up: boolean;
  checkedAt: number;
  seenAt: number | null;
  misses: number;
  why: string | null;
  reading: Reading | null;
  spec: Spec | null;
  specNote: string | null;
};
export type MachinesFile = { at: number; machines: MachineState[] };

/** Each read's own limit; the reads run side by side, so one collection ends within about TIMEOUT_S + 2 seconds. */
const TIMEOUT_S = 22;
const LIMIT = ["-k", "2", String(TIMEOUT_S)];
const SSH = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=6"];

export const machinesPath = (home: string): string => join(home, "state", "machines.json");
const alertsPath = (home: string): string => join(home, "state", "machines-alerts.json");

const readJson = (path: string): unknown => {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    return null;
  }
};
const writeJson = (path: string, value: unknown): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${path}.tmp`, path);
};

/** DORI_HOME/state/machines.json, or null when there is none yet or it is not a collection. */
export function readMachines(home: string): MachinesFile | null {
  const v = readJson(machinesPath(home)) as Partial<MachinesFile> | null;
  return v && typeof v.at === "number" && Array.isArray(v.machines) ? (v as MachinesFile) : null;
}

const run = (exec: Exec, cmd: string, argv: string[]): Promise<ExecResult> =>
  exec(cmd, argv).catch((e: unknown) => ({ code: -1, stdout: "", stderr: e instanceof Error ? e.message : String(e) }));
const reason = (out: ExecResult): string =>
  `exit ${out.code}: ${(out.stderr.trim().split("\n")[0] ?? "") || "no answer"}`.slice(0, 200);
const quote = (s: string): string => `'${s.replaceAll("'", `'\\''`)}'`;

type Read = { up: boolean; why: string | null; reading: Reading | null; spec: Spec | null };

/**
 * One read: a tailscale ping for a ping entry, else the kind's script (here, or as one ssh command). The hardware is
 * read every time with the rest: a few small files and sysctls in the same command cost nothing worth caching.
 */
async function readOne(exec: Exec, m: Machine): Promise<Read> {
  if (m.kind === "ping") {
    const out = await run(exec, "timeout", [...LIMIT, "tailscale", "ping", "-c", "1", "--until-direct=false", m.ping!]);
    return { up: out.code === 0, why: out.code === 0 ? null : reason(out), reading: null, spec: null };
  }
  const script = m.kind === "mac" ? MAC_SCRIPT : LINUX_SCRIPT;
  const out =
    m.ssh === null
      ? await run(exec, "timeout", [...LIMIT, "sh", "-c", script])
      : await run(exec, "timeout", [...LIMIT, "ssh", ...SSH, "--", m.ssh, `sh -c ${quote(script)}`]);
  // The script's exit code is its last line's: the output itself says whether the computer answered.
  if (!out.stdout.includes("@@LOAD")) return { up: false, why: reason(out), reading: null, spec: null };
  return m.kind === "mac"
    ? { up: true, why: null, reading: parseMac(out.stdout), spec: macSpec(out.stdout) }
    : { up: true, why: null, reading: parseLinux(out.stdout), spec: linuxSpec(out.stdout) };
}

/**
 * Reads every computer at once and writes DORI_HOME/state/machines.json; one that does not answer never holds up the
 * others. With `alertTo` (a Discord channel), each power change is sent once through DORI_HOME/bin/dori-reply and
 * recorded in DORI_HOME/state/machines-alerts.json; a failed send is not recorded, so the next run sends it again.
 */
export async function collectMachines(
  exec: Exec,
  home: string,
  cfg: MachinesConfig,
  o: { now: number; alertTo: string | null; log: (line: string) => void },
): Promise<MachinesFile> {
  const before = readMachines(home)?.machines ?? [];
  const reads = await Promise.all(cfg.list.map((m) => readOne(exec, m)));
  const machines = cfg.list.map((m, i): MachineState => {
    const r = reads[i]!;
    const last = before.find((x) => x.name === m.name);
    return {
      name: m.name,
      kind: m.kind,
      battery: m.battery,
      up: r.up,
      checkedAt: o.now,
      seenAt: r.up ? o.now : (last?.seenAt ?? null),
      misses: r.up ? 0 : (last?.misses ?? 0) + 1,
      why: r.why,
      reading: r.reading,
      spec: r.spec ?? last?.spec ?? null,
      specNote: m.spec,
    };
  });
  const file = { at: o.now, machines };
  writeJson(machinesPath(home), file);
  if (o.alertTo) await sendAlerts(exec, home, machines, o.alertTo, o.log);
  return file;
}

async function sendAlerts(exec: Exec, home: string, machines: MachineState[], to: string, log: (l: string) => void) {
  const marks = (readJson(alertsPath(home)) ?? {}) as AlertMarks;
  for (const m of machines) {
    const { mark, text } = alertFor(m, marks[m.name] ?? {});
    if (text) {
      const out = await run(exec, "timeout", ["-k", "2", "30", join(home, "bin", "dori-reply"), to, text]);
      if (out.code !== 0) {
        log(`MACHINES_ALERT_FAILED ${m.name} (${reason(out)})`);
        continue;
      }
      log(`MACHINES_ALERT ${m.name} ${text.replaceAll("\n", " / ")}`);
    }
    marks[m.name] = mark;
  }
  writeJson(alertsPath(home), marks);
}
