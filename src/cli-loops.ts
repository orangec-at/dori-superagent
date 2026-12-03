import { backlogAdd, backlogDecide, backlogDrop, backlogImport, backlogPriority, IMPORT_LIMIT } from "./backlog.ts";
import { need, one, textOf, USAGE, type Args } from "./cli-args.ts";
import { autopilotStatus } from "./autopilot.ts";
import { startAfter } from "./autostart.ts";
import { dutyTick } from "./duty.ts";
import type { Deps } from "./harness.ts";
import { beat } from "./heartbeat.ts";
import { Refusal } from "./refusal.ts";
import { HOUR, type LoopOpts, loopTick, msUntilNext, summary } from "./loop.ts";
import { acquire, release } from "./loop-lock.ts";
import { saveLoopLimits } from "./loop-pull.ts";
import { onTerm, type Term } from "./loop-term.ts";
import { autoSelfUpdate, spawnSelfUpdate } from "./self-update-run.ts";

export { runTimer } from "./cli-timer.ts";

/** `newTerm`: how the loop learns it should stop between passes (SIGTERM by default; tests pass their own). */
export async function runDuty(d: Deps, a: Args, x: string | undefined, newTerm: () => Term = onTerm): Promise<number> {
  if (x === "stop") {
    d.store.setStop(d.now(), one(a, "text") ?? "stopped by hand", "duty");
    console.log("DUTY STOPPED");
    return 0;
  }
  if (x === "resume") {
    d.store.clearStop("duty");
    console.log("DUTY RESUMED");
    return 0;
  }
  if (x === "status") {
    const stop = d.store.stop("duty");
    console.log(stop ? `stopped: ${stop.reason}` : "running (no stop file)");
    return 0;
  }
  if (x === "autopilot") {
    console.log(JSON.stringify(autopilotStatus(d), null, 2));
    return 0;
  }
  if (x !== undefined) throw new Refusal(`unknown duty command ${x}\n\n${USAGE}`);
  const interval = Number(one(a, "interval") ?? "60") * 1000;
  // Bun.sleep(NaN) and any Bun.sleep under 1 ms return at once, so a bad value would run duty passes back to back.
  if (!(Number.isFinite(interval) && interval >= 1))
    throw new Refusal("--interval must be a number of seconds, 0.001 or more");
  // One duty loop per home: two would deliver the same inbox twice and nudge every lane twice.
  const lock = d.store.lockPath("duty");
  const held = acquire(d, lock);
  if ("holder" in held) throw new Refusal(`another duty loop runs in this home (${held.holder})`);
  const term = newTerm();
  try {
    for (;;) {
      for (const e of await dutyTick(d))
        console.log(`DUTY ${[e.lane ?? e.pane, e.action].filter(Boolean).join(" ")}${e.detail ? `: ${e.detail}` : ""}`);
      beat(d.store.root, "duty", d.now());
      if (one(a, "once")) break;
      if (term.stopped()) {
        console.log("DUTY STOPPED by SIGTERM after this pass");
        break;
      }
      await term.wait(interval);
      if (term.stopped()) {
        console.log("DUTY STOPPED by SIGTERM between passes");
        break;
      }
    }
  } finally {
    term.off();
    release(d, held.nonce, lock);
  }
  return 0;
}

/**
 * `startSelfUpdate`: what the trigger after each pass starts (the detached process; tests pass a stub). `newTerm`: as
 * for runDuty.
 */
export async function runLoop(
  d: Deps,
  a: Args,
  x: string | undefined,
  startSelfUpdate: (d: Deps) => void = spawnSelfUpdate,
  newTerm: () => Term = onTerm,
): Promise<number> {
  if (x === "stop") {
    d.store.setStop(d.now(), one(a, "text") ?? "stopped by hand");
    console.log("LOOP STOPPED");
    return 0;
  }
  if (x === "resume") {
    d.store.clearStop();
    console.log("LOOP RESUMED");
    return 0;
  }
  if (x === "status") {
    const stop = d.store.stop();
    const last = d.store.lastRun();
    const age = last ? Math.round((d.now() - last.at) / 60_000) : undefined;
    console.log(
      stop
        ? `stopped: ${stop.reason}`
        : `armed (no stop file; ${age === undefined ? "no run recorded yet" : `last run ${age}m ago`})`,
    );
    console.log(last ? summary(last) : "no run yet");
    return 0;
  }
  if (x !== undefined) throw new Refusal(`unknown loop command ${x}\n\n${USAGE}`);
  const interval = Number(one(a, "interval") ?? String(HOUR / 1000)) * 1000;
  const opts = {
    interval,
    maxLanes: Number(one(a, "max-lanes") ?? process.env["DORI_MAX_LANES"] ?? "3"),
    maxStarts: Number(one(a, "max-starts") ?? process.env["DORI_MAX_STARTS"] ?? "2"),
    force: one(a, "force") === "true",
    ...((one(a, "max-load") ?? process.env["DORI_MAX_LOAD"])
      ? { maxLoad: Number(one(a, "max-load") ?? process.env["DORI_MAX_LOAD"]) }
      : {}),
  };
  const count = (n: number): boolean => Number.isInteger(n) && n >= 0;
  if (
    !(Number.isFinite(interval) && interval > 0) ||
    !count(opts.maxLanes) ||
    !count(opts.maxStarts) ||
    !(opts.maxLoad === undefined || (Number.isFinite(opts.maxLoad) && opts.maxLoad > 0))
  ) {
    throw new Refusal(
      "--interval and --max-load must be finite positive numbers; --max-lanes and --max-starts whole numbers >= 0",
    );
  }
  saveLoopLimits(d, { maxLanes: opts.maxLanes, maxStarts: opts.maxStarts, maxLoad: opts.maxLoad });
  const term = newTerm();
  try {
    return await loopPasses(d, a, opts, term, startSelfUpdate);
  } finally {
    term.off();
  }
}

async function loopPasses(
  d: Deps,
  a: Args,
  opts: LoopOpts,
  term: Term,
  startSelfUpdate: (d: Deps) => void,
): Promise<number> {
  for (;;) {
    let ran = false;
    try {
      const run = await loopTick(d, opts);
      ran = !run.skipped;
      console.log(
        run.skipped
          ? `LOOP skipped: ${run.skipped}`
          : `LOOP started=${run.started.length} findings=${run.findings.length} asked=${run.asked.length}`,
      );
    } catch (e) {
      console.error(`LOOP ERROR ${e instanceof Error ? e.message : String(e)}`);
      if (one(a, "once")) return 1;
    }
    // A pass that failed or skipped still went round: the watchdog looks for a loop that stopped going round.
    beat(d.store.root, "loop", d.now());
    // Only after a pass that ran: a stopped loop, one that lost the lock, and a one-off --once run start nothing. Nor
    // does a loop that got SIGTERM: that is usually a self-update restarting it, which a new run would only race.
    if (ran && !one(a, "once") && term.stopped()) console.log("SELF_UPDATE_OFF the loop got SIGTERM; it is exiting");
    else if (ran && !one(a, "once")) {
      try {
        console.log(autoSelfUpdate(d, startSelfUpdate));
      } catch (e) {
        console.error(`SELF_UPDATE_ERROR ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (one(a, "once")) break;
    opts.force = false;
    if (term.stopped()) {
      console.log("LOOP STOPPED by SIGTERM after this pass");
      break;
    }
    await term.wait(msUntilNext(d, opts.interval ?? HOUR));
    if (term.stopped()) {
      console.log("LOOP STOPPED by SIGTERM between passes");
      break;
    }
  }
  return 0;
}

export async function runBacklog(d: Deps, a: Args, x: string | undefined): Promise<number> {
  if (x === "add") {
    const id = need(a.pos[2], "item id");
    const p = one(a, "priority");
    const title = one(a, "title");
    const cwd = one(a, "cwd");
    const decision = one(a, "decision");
    const item = backlogAdd(d, id, need(one(a, "brief"), "--brief"), {
      ...(title !== undefined ? { title } : {}),
      ...(cwd !== undefined ? { cwd } : {}),
      ...(decision !== undefined ? { decision } : {}),
      ...(p !== undefined ? { priority: Number(p) } : {}),
    });
    console.log(`ADDED ${item.id} p${item.priority}${item.decision ? " (needs decision)" : ""}`);
    for (const line of await startAfter(d, "autostart after backlog add")) console.log(`AUTOSTART ${line}`);
  } else if (x === "list" || x === undefined) {
    for (const i of d.store.items()) {
      console.log(
        `${i.id.padEnd(24)} ${i.status.padEnd(8)} p${i.priority}  ${i.decision ? `DECIDE: ${i.decision}` : i.title}`,
      );
    }
  } else if (x === "decide") {
    const id = need(a.pos[2], "item id");
    backlogDecide(d, id, await textOf(a));
    console.log(`DECIDED ${id}`);
  } else if (x === "priority") {
    const id = need(a.pos[2], "item id");
    const p = Number(need(one(a, "priority"), "--priority"));
    backlogPriority(d, id, p);
    console.log(`PRIORITY ${id} p${p}`);
  } else if (x === "drop") {
    const id = need(a.pos[2], "item id");
    backlogDrop(d, id, one(a, "text"));
    console.log(`DROPPED ${id}`);
  } else if (x === "import") {
    const { added, capped } = await backlogImport(
      d,
      need(a.pos[2], "owner/repo"),
      one(a, "label") ?? "dori",
      one(a, "cwd"),
    );
    console.log(`IMPORTED ${added.length}${added.length ? `: ${added.join(", ")}` : ""}`);
    if (capped)
      console.error(
        `WARNING: gh returned ${IMPORT_LIMIT} issues, the import limit; some labelled issues may be missing`,
      );
  } else {
    throw new Refusal(`unknown backlog command ${x}\n\n${USAGE}`);
  }
  return 0;
}
