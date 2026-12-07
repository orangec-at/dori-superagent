import { describe, expect, test } from "bun:test";
import { askAdd, askClose, parseOptions } from "../src/asks.ts";
import { done, hold, ready, startLane } from "../src/lanes.ts";
import { HOUR } from "../src/loop.ts";
import { setup } from "./loop-setup.ts";

describe("dori hold", () => {
  test("a held READY lane drops out of the audit until its ask closes; hold needs READY and does not block done", async () => {
    const { w, d, brief, tick } = setup();
    const merge = await startLane(d, "wait-merge", brief, { group: "w1" });
    const verdict = await startLane(d, "wait-verdict", brief, { group: "w1" });
    await startLane(d, "still-working", brief, { group: "w1" });
    await ready(d, "wait-merge", "done", ["https://github.com/acme/app/pull/5"]);
    await ready(d, "wait-verdict", "done", ["https://github.com/acme/app/pull/6"]);
    for (const l of [merge, verdict]) w.panes.get(l.paneId)!.status = "idle";
    expect(() => hold(d, "still-working", { reason: "x" })).toThrow("not ready");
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
});
