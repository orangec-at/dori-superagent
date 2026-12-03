import { describe, expect, spyOn, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "../src/cli-args.ts";
import { runDuty, runLoop } from "../src/cli-loops.ts";
import { beat, readBeat } from "../src/heartbeat.ts";
import type { Term } from "../src/loop-term.ts";
import { loadWatchdog, WATCHDOG_DEFAULTS, watchdogTick } from "../src/watchdog.ts";
import { href, World } from "./fake.ts";
import { setup } from "./harness-setup.ts";

const MIN = 60_000;
const alive = (pid: number): boolean => pid === 42;
const once: () => Term = () => ({ stopped: () => true, wait: async () => {}, off: () => {} });

async function quiet<T>(body: () => Promise<T>): Promise<T> {
  const log = spyOn(console, "log").mockImplementation(() => {});
  try {
    return await body();
  } finally {
    log.mockRestore();
  }
}

function rig() {
  const s = setup();
  s.w.addPane("w1:p3", "idle");
  s.d.store.setRole("duty-loop", href("w1:p3"));
  beat(s.d.store.root, "duty", s.w.clock, 42);
  beat(s.d.store.root, "loop", s.w.clock, 43);
  return s;
}

describe("heartbeats", () => {
  test("every pass of the duty and hourly loops writes its heartbeat: the injected time and this process", async () => {
    const w = new World();
    const d = w.deps();
    expect(await quiet(() => runDuty(d, parse(["duty", "--once"]), undefined, once))).toBe(0);
    expect(readBeat(d.store.root, "duty")).toEqual({ at: new Date(w.clock).toISOString(), pid: process.pid });
    w.clock += 90 * MIN;
    d.store.setStop(d.now(), "maintenance");
    expect(await quiet(() => runLoop(d, parse(["loop", "--once"]), undefined, () => {}, once))).toBe(0);
    // A stopped loop still goes round, so it is not reported as stalled.
    expect(readBeat(d.store.root, "loop")).toEqual({ at: new Date(w.clock).toISOString(), pid: process.pid });
  });
});

describe("dori watchdog", () => {
  test("a loop past its limit is told to the lead once per stall, and again after it beat and stalled anew", async () => {
    const { w, d, lead } = rig();
    w.clock += 5 * MIN;
    expect(await watchdogTick(d, alive)).toEqual(["WATCHDOG_OK duty 5m", "WATCHDOG_OK loop 5m"]);
    expect(lead.received).toEqual([]);

    w.clock += MIN;
    const [duty] = await watchdogTick(d, alive);
    expect(duty).toStartWith("WATCHDOG_ALERT duty(w1:p3): 마지막 바퀴");
    expect(lead.received).toHaveLength(1);
    expect(lead.received[0]).toStartWith("[WATCHDOG]");
    expect(lead.received[0]).toContain("6분 전, 기준 5분), pid 42 살아 있음");

    w.clock += 30 * MIN;
    expect((await watchdogTick(d, alive))[0]).toStartWith("WATCHDOG_TOLD duty");
    expect(lead.received).toHaveLength(1);

    beat(d.store.root, "duty", w.clock, 7);
    expect((await watchdogTick(d, alive))[0]).toBe("WATCHDOG_OK duty 0m");
    w.clock += 10 * MIN;
    await watchdogTick(d, alive);
    expect(lead.received).toHaveLength(2);
    expect(lead.received[1]).toContain("pid 7 없음(죽음)");
  });

  test("a loop with no heartbeat at all is told once", async () => {
    const { d, lead } = rig();
    writeFileSync(join(d.store.root, "config.json"), JSON.stringify({ watchdog: { limits: { standing: 30 } } }));
    expect((await watchdogTick(d, alive)).at(-1)).toStartWith("WATCHDOG_ALERT standing: heartbeat 가 없다");
    expect(await watchdogTick(d, alive)).toContain("WATCHDOG_TOLD standing stalled since missing");
    expect(lead.received).toHaveLength(1);
  });

  test("limits come from config.json; false stops watching a loop; a bad value is refused", () => {
    const { d } = rig();
    const config = join(d.store.root, "config.json");
    expect(loadWatchdog(d.store.root)).toEqual(WATCHDOG_DEFAULTS);
    writeFileSync(config, JSON.stringify({ watchdog: { limits: { duty: 10, loop: false } } }));
    expect(loadWatchdog(d.store.root)).toEqual({ duty: 10, loop: false });
    writeFileSync(config, JSON.stringify({ watchdog: { limits: { duty: 0 } } }));
    expect(() => loadWatchdog(d.store.root)).toThrow("watchdog.limits.duty must be a positive number");
    writeFileSync(config, JSON.stringify({ watchdog: 5 }));
    expect(() => loadWatchdog(d.store.root)).toThrow('watchdog must be { "limits"');
  });

  test("while the duty loop is stalled, each run flushes the lead's inbox in its place", async () => {
    const { w, d, lead } = rig();
    w.clock += 6 * MIN;
    lead.status = "working";
    await watchdogTick(d, alive);
    expect(lead.received).toEqual([]);
    expect(d.store.queued(href("w1:p1"))).toHaveLength(1);

    lead.status = "idle";
    w.clock += MIN;
    expect((await watchdogTick(d, alive))[0]).toStartWith("WATCHDOG_TOLD duty");
    expect(lead.received).toHaveLength(1);
    expect(lead.received[0]).toContain("[WATCHDOG]");
    expect(d.store.queued(href("w1:p1"))).toEqual([]);
  });

  test("with no lead registered nothing counts as told, so the next run tries again", async () => {
    const w = new World();
    const d = w.deps();
    const err = spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      expect((await watchdogTick(d, alive))[0]).toStartWith("WATCHDOG_ALERT duty: heartbeat 가 없다");
      expect((await watchdogTick(d, alive))[0]).toStartWith("WATCHDOG_ALERT duty: heartbeat 가 없다");
    } finally {
      err.mockRestore();
    }
  });
});
