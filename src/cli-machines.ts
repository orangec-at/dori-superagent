import { USAGE } from "./cli-args.ts";
import type { Deps } from "./harness.ts";
import { machinesConfig } from "./machines.ts";
import { specLine } from "./machines-spec.ts";
import { collectMachines, machinesPath } from "./machines-collect.ts";
import { Refusal } from "./refusal.ts";

/** DORI_MACHINES_ALERT_TO sends the alerts to another Discord channel instead of board.json's (a test run). */
const ALERT_ENV = "DORI_MACHINES_ALERT_TO";

/**
 * `dori machines collect`: one MACHINE line per computer of board.json `machines.list`, then
 * `MACHINES <machines.json> up=<n>/<all>`; NO_MACHINES when the list is empty.
 */
export async function runMachines(d: Deps, x: string | undefined): Promise<number> {
  if (x !== "collect") throw new Refusal(`unknown machines command ${x ?? ""}\n\n${USAGE}`);
  const home = d.store.root;
  const cfg = machinesConfig(home);
  if (cfg.list.length === 0) {
    console.log("NO_MACHINES (DORI_HOME/board.json machines.list is empty)");
    return 0;
  }
  const env = process.env[ALERT_ENV]?.trim();
  if (env !== undefined && env !== "" && !/^\d{5,30}$/.test(env))
    throw new Refusal(`${ALERT_ENV} must be a channel id`);
  const alertTo = env || cfg.alertTo;
  const log = (line: string): void => console.log(line);
  const file = await collectMachines(d.exec, home, cfg, { now: d.now(), alertTo, log });
  for (const m of file.machines) {
    const p = m.reading?.power;
    const battery = p?.pct == null ? "" : ` battery=${p.pct}%${p.charging ? " charging" : ""}`;
    const power = p ? ` ac=${p.ac ?? "?"}${battery}` : "";
    const load = m.reading?.load ? ` load=${m.reading.load.join("/")}` : "";
    const hw = m.spec ? specLine(m.spec) : m.specNote;
    const spec = hw ? ` spec="${hw}"` : "";
    console.log(`MACHINE ${m.name} ${m.up ? "up" : `unseen misses=${m.misses} (${m.why})`}${load}${power}${spec}`);
  }
  const up = file.machines.filter((m) => m.up).length;
  console.log(`MACHINES ${machinesPath(home)} up=${up}/${file.machines.length} alerts=${alertTo ? "on" : "off"}`);
  return 0;
}
