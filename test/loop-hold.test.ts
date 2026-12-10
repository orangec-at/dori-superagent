import { describe, expect, test } from "bun:test";
import { askAdd, askClose, parseOptions } from "../src/asks.ts";
import { main } from "../src/cli.ts";
import { done, hold, ready, report, startLane } from "../src/lanes.ts";
import { HOUR } from "../src/loop.ts";
import { setup } from "./loop-setup.ts";

describe("dori hold", () => {
  test("the CLI sets and clears a hold, with --clear before or after the key; a new report drops it", async () => {
    const { d, brief } = setup();
    await startLane(d, "cli-lane", brief, { group: "w1" });
    await ready(d, "cli-lane", "done", ["https://github.com/acme/app/pull/7"]);
    expect(await main(["hold", "cli-lane", "--reason", "merge approval"], d)).toBe(0);
    expect(d.store.lane("cli-lane")!.hold).toMatchObject({ reason: "merge approval" });
    expect(await main(["hold", "cli-lane", "--clear"], d)).toBe(0);
    expect(d.store.lane("cli-lane")!.hold).toBeUndefined();
    expect(await main(["hold", "cli-lane", "--reason", "again"], d)).toBe(0);
    expect(await main(["hold", "--clear", "cli-lane"], d)).toBe(0);
    expect(d.store.lane("cli-lane")!.hold).toBeUndefined();
    hold(d, "cli-lane", { reason: "again" });
    await report(d, "cli-lane", "reopened for a fix", "working");
    expect(d.store.lane("cli-lane")!.hold).toBeUndefined();
  });

  test("a held READY lane drops out of the audit until its ask closes; hold needs READY and does not block done", async () => {
    const { w, d, brief, tick } = setup();
    const merge = await startLane(d, "wait-merge", brief, { group: "w1" });
    const verdict = await startLane(d, "wait-verdict", brief, { group: "w1" });
    await startLane(d, "still-working", brief, { group: "w1" });
    await ready(d, "wait-merge", "done", ["https://github.com/acme/app/pull/5"]);
    await ready(d, "wait-verdict", "done", ["https://github.com/acme/app/pull/6"]);
    for (const l of [merge, verdict]) w.panes.get(l.paneId)!.status = "idle";
    expect(() => hold(d, "still-working", { reason: "x" })).toThrow("only a READY or WAITING lane can be held");
    expect(() => hold(d, "wait-verdict", { reason: "x", ask: "no-such-ask" })).toThrow("no ask");
    askAdd(d.store.root, "try-it", { question: "how was it?", options: parseOptions(["A=ok", "B=no"]), now: w.clock });
    hold(d, "wait-merge", { reason: "merge approval" });
    hold(d, "wait-verdict", { reason: "human trying it", ask: "try-it" });
    w.gh = () => ({ code: 0, stdout: JSON.stringify({ state: "OPEN" }) });

    w.clock += 4 * HOUR;
    const notClosed = async () =>
      (await tick({ force: true, maxStarts: 0 })).findings.filter((f) => f.includes("not closed"));
    expect(await notClosed()).toEqual([]);
    askClose(d.store.root, "try-it", w.clock);
    expect(await notClosed()).toEqual(["wait-verdict READY 4h ago, not closed: dori done wait-verdict"]);
    hold(d, "wait-merge", { clear: true });
    expect((await notClosed()).sort()).toEqual([
      "wait-merge READY 4h ago, not closed: dori done wait-merge",
      "wait-verdict READY 4h ago, not closed: dori done wait-verdict",
    ]);

    hold(d, "wait-merge", { reason: "merge approval" });
    await done(d, "wait-merge");
    expect(d.store.lane("wait-merge")).toMatchObject({ status: "done" });
    expect(d.store.lane("wait-merge")!.hold).toBeUndefined();
  });

  test("a held WAITING lane drops out of the 'waiting Nh' finding until its ask closes, then comes back with its full age", async () => {
    const { w, d, brief, tick } = setup();
    const appr = await startLane(d, "wait-go2", brief, { group: "w1" });
    const free = await startLane(d, "wait-free", brief, { group: "w1" });
    await report(d, "wait-go2", "WAITING: go 2 approval", "waiting");
    await report(d, "wait-free", "WAITING: CI", "waiting");
    for (const l of [appr, free]) w.panes.get(l.paneId)!.status = "idle";
    askAdd(d.store.root, "go2", { question: "go 2?", options: parseOptions(["A=go", "C=hold"]), now: w.clock });
    expect(await main(["hold", "wait-go2", "--reason", "go 2 approval", "--ask", "go2"], d)).toBe(0);
    hold(d, "wait-free", { reason: "CI is slow" });

    w.clock += 4 * HOUR;
    const waiting = async () =>
      (await tick({ force: true, maxStarts: 0 })).findings.filter((f) => f.includes(" waiting ")).sort();
    expect(await waiting()).toEqual([]);
    w.clock += 5 * HOUR;
    askClose(d.store.root, "go2", w.clock);
    expect(await waiting()).toEqual(["wait-go2 waiting 9h on: WAITING: go 2 approval"]);
    hold(d, "wait-free", { clear: true });
    expect(await waiting()).toEqual([
      "wait-free waiting 9h on: WAITING: CI",
      "wait-go2 waiting 9h on: WAITING: go 2 approval",
    ]);
  });

  test("a WAITING hold ends with the next status report, READY or done; a gone pane is still flagged", async () => {
    const { w, d, brief, tick } = setup();
    const a = await startLane(d, "w-a", brief, { group: "w1" });
    const b = await startLane(d, "w-b", brief, { group: "w1" });
    await report(d, "w-a", "WAITING: x", "waiting");
    await report(d, "w-b", "WAITING: y", "waiting");
    hold(d, "w-a", { reason: "x" });
    await report(d, "w-a", "go received, working", "working");
    expect(d.store.lane("w-a")!.hold).toBeUndefined();
    expect(() => hold(d, "w-a", { reason: "x" })).toThrow("only a READY or WAITING lane can be held");
    await report(d, "w-a", "WAITING: again", "waiting");
    hold(d, "w-a", { reason: "x" });
    await report(d, "w-a", "WAITING: still", "waiting");
    expect(d.store.lane("w-a")!.hold).toBeUndefined();
    hold(d, "w-a", { reason: "x" });
    await ready(d, "w-a", "done", ["https://github.com/acme/app/pull/9"]);
    expect(d.store.lane("w-a")!.hold).toBeUndefined();

    hold(d, "w-b", { reason: "y" });
    w.panes.delete(b.paneId);
    w.panes.get(a.paneId)!.status = "idle";
    expect((await tick({ force: true, maxStarts: 0 })).findings).toContain(`w-b pane ${b.paneId} is gone`);
  });
});
