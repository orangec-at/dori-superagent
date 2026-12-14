import { describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { leadRotationTick } from "../src/lead-rotate.ts";
import { LEAD_ROTATION_DEFAULTS, rotationLog } from "../src/lead-rotate-state.ts";
import { footer, handoffFile, rig } from "./lead-rotate-setup.ts";

describe("lead rotation and running delegations", () => {
  const running = (d: { store: { root: string } }, at: number, start?: string) =>
    writeFileSync(
      join(d.store.root, "delegate-runs.jsonl"),
      `${JSON.stringify({ at: new Date(at).toISOString(), agent: "bido", text: "영상", until: new Date(at + 3_600_000).toISOString(), pid: 200, start })}\n`,
    );
  const parents: Record<number, number> = { 200: 150, 150: 101 };

  test("the same wait is logged and reported once, not on every duty pass", async () => {
    const { w, d, lead, procs } = rig();
    const p = { ...procs, parentOf: (pid: number) => parents[pid] };
    running(d, w.clock);
    lead.screen = footer("350K");
    await leadRotationTick(d, p);
    writeFileSync(handoffFile(lead.received.at(-1)!), "# handoff\n");
    expect(await leadRotationTick(d, p)).toMatchObject([{ action: "lead-rotate-waiting" }]);
    w.clock += 60_000;
    expect(await leadRotationTick(d, p)).toEqual([]);
    expect(await leadRotationTick(d, p)).toEqual([]);
    const waits = readFileSync(rotationLog(d.store.root), "utf8").split("[LEAD ROTATE WAITING]").length - 1;
    expect(waits).toBe(1);
  });

  test("a pid now held by a later process (start time differs) does not hold a rotation", async () => {
    const { w, d, lead, killed, procs } = rig();
    const p = { ...procs, parentOf: (pid: number) => parents[pid], startOf: () => "222" };
    running(d, w.clock, "111");
    lead.screen = footer("350K");
    await leadRotationTick(d, p);
    writeFileSync(handoffFile(lead.received.at(-1)!), "# handoff\n");
    expect(await leadRotationTick(d, p)).toMatchObject([{ action: "lead-rotated" }]);
    expect(killed).toEqual([101]);
  });

  test("the same process (start time matches) still holds a rotation", async () => {
    const { w, d, lead, killed, procs } = rig();
    const p = { ...procs, parentOf: (pid: number) => parents[pid], startOf: () => "111" };
    running(d, w.clock, "111");
    lead.screen = footer("350K");
    await leadRotationTick(d, p);
    writeFileSync(handoffFile(lead.received.at(-1)!), "# handoff\n");
    expect(await leadRotationTick(d, p)).toMatchObject([{ action: "lead-rotate-waiting" }]);
    expect(killed).toEqual([]);
  });

  test("a rotation waits while a delegation runs under the lead agent, then goes after handoffMinutes with the pid named", async () => {
    const { w, d, lead, killed, procs } = rig();
    const p = { ...procs, parentOf: (pid: number) => parents[pid] };
    running(d, w.clock);
    lead.screen = footer("350K");
    await leadRotationTick(d, p);
    writeFileSync(handoffFile(lead.received.at(-1)!), "# handoff\n");
    expect(await leadRotationTick(d, p)).toMatchObject([{ action: "lead-rotate-waiting" }]);
    expect(killed).toEqual([]);
    expect(readFileSync(rotationLog(d.store.root), "utf8")).toContain("pid 200");
    w.clock += LEAD_ROTATION_DEFAULTS.handoffMinutes * 60_000;
    expect(await leadRotationTick(d, p)).toMatchObject([{ action: "lead-rotated" }]);
    expect(killed).toEqual([101]);
    expect(readFileSync(rotationLog(d.store.root), "utf8")).toContain(
      "[LEAD ROTATED] w1:p1: context 350K >= 300K; 위임 1개 끊김(pid 200)",
    );
  });

  test("a detached delegation does not hold a rotation", async () => {
    const { w, d, lead, killed, procs } = rig();
    const p = { ...procs, parentOf: (pid: number) => (pid === 200 ? 1 : undefined) };
    running(d, w.clock);
    lead.screen = footer("350K");
    await leadRotationTick(d, p);
    writeFileSync(handoffFile(lead.received.at(-1)!), "# handoff\n");
    expect(await leadRotationTick(d, p)).toMatchObject([{ action: "lead-rotated" }]);
    expect(killed).toEqual([101]);
  });
});
