// Which processes in front of the lead pane are its agent, and which running delegations would die with it.
import { basename } from "node:path";
import { type RunningDelegation, runningDelegations } from "./running-delegations.ts";
import type { Deps } from "./harness.ts";
import type { Probe } from "./runtime/types.ts";
import type { Procs } from "./self-update-restart.ts";

/** The pids of the agent processes in front of the pane. */
export const agentPids = (probe: Probe, agent: string): number[] =>
  (probe.foreground ?? [])
    .filter((p) => p.name === agent || basename(p.argv[0] ?? "") === agent)
    .flatMap((p) => (p.pid === undefined ? [] : [p.pid]));

export const leadAgent = (d: Deps): string => basename(d.agentCmd.split(" ")[0] ?? d.agentCmd);

/**
 * Running delegations started under the lead's agent (its pid is up their parent chain): stopping the agent ends them
 * with it. One started with `dori delegate --detach` runs under systemd and does not count, nor does one whose pid now
 * belongs to a later process (its start time differs from the one recorded: the run was SIGKILLed and wrote no end).
 */
export function heldDelegations(d: Deps, probe: Probe, procs: Procs): RunningDelegation[] {
  const parentOf = procs.parentOf;
  if (parentOf === undefined) return [];
  const agents = new Set(agentPids(probe, leadAgent(d)));
  const now = d.now();
  return runningDelegations(d.store.root).filter((r) => {
    if (r.pid === undefined || r.until <= now) return false;
    if (r.start !== undefined && procs.startOf !== undefined && procs.startOf(r.pid) !== r.start) return false;
    for (let p: number | undefined = r.pid, i = 0; p !== undefined && p > 1 && i < 64; p = parentOf(p), i++)
      if (agents.has(p)) return true;
    return false;
  });
}
