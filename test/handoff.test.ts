import { describe, expect, spyOn, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "../src/cli-args.ts";
import { laneHandoffPath, runHandoff } from "../src/cli-watch.ts";
import { HANDOFF_FORM, HANDOFF_SECTIONS, parseHandoff } from "../src/handoff-form.ts";
import { BASELINE_MS, leadRotationTick } from "../src/lead-rotate.ts";
import { writeSession } from "../src/lead-rotate-state.ts";
import { addTimer } from "../src/timers.ts";
import { World } from "./fake.ts";
import { setup } from "./harness-setup.ts";

const sections = HANDOFF_SECTIONS.map((s) => `## ${s}\n- x\n`).join("\n");
const handoff = (json: object): string =>
  `# 인계\n\n${sections}\n\`\`\`json\n${JSON.stringify(json, null, 2)}\n\`\`\`\n`;

async function run(argv: string[], d = new World().deps(), alive = (pid: number) => pid === 42) {
  const lines: string[] = [];
  const log = spyOn(console, "log").mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
  try {
    const code = await runHandoff(d, parse(["handoff", ...argv]), argv[0], alive);
    return { code, lines };
  } finally {
    log.mockRestore();
  }
}

describe("the handoff form", () => {
  test("the printed form holds, and a broken one names each problem", () => {
    expect(parseHandoff(HANDOFF_FORM)).toMatchObject({ problems: [], data: { next: expect.any(Array) } });
    const bad = `## 진행 중인 일\n\n\`\`\`json\n{"watches": [{"name": "x", "kind": "pid", "check": "ps"}, {"kind": "cron"}], "next": []}\n\`\`\`\n`;
    const { data, problems } = parseHandoff(bad);
    expect(data).toBeUndefined();
    expect(problems).toContain('section "## 이상했던 점" is missing');
    expect(problems).not.toContain('section "## 진행 중인 일" is missing');
    expect(problems).toContain("watches[0].pid must be a process id");
    expect(problems).toContain("watches[1].kind must be one of pid, unit, dori-timer");
    expect(problems).toContain('"next" must list 1 to 3 things to do');
    expect(parseHandoff(sections).problems).toEqual(["the ```json block is missing"]);
    expect(parseHandoff(`${sections}\n\`\`\`json\n{oops\n\`\`\`\n`).problems[0]).toStartWith(
      "the json block does not parse",
    );
  });

  test("dori handoff check reports each watch alive or dead and exits 1 when one is dead", async () => {
    const w = new World();
    const d = w.deps();
    w.reviewer = (argv) => ({
      code: argv.at(-1) === "up.timer" ? 0 : 3,
      stdout: argv.at(-1) === "up.timer" ? "active\n" : "inactive\n",
    });
    addTimer(d, "pr-nudge", w.clock + 60_000, "check PR");
    const file = join(d.store.root, "h.md");
    const watch = (name: string, extra: object) => ({ name, check: `check ${name}`, ...extra });
    writeFileSync(
      file,
      handoff({
        watches: [
          watch("duty", { kind: "pid", pid: 42 }),
          watch("old", { kind: "pid", pid: 9 }),
          watch("up", { kind: "unit", unit: "up.timer" }),
          watch("down", { kind: "unit", unit: "down.service" }),
          watch("nudge", { kind: "dori-timer", id: "pr-nudge" }),
          watch("gone", { kind: "dori-timer", id: "nope" }),
        ],
        next: ["a", "b", "c"],
      }),
    );
    const r = await run(["check", file], d);
    expect(r.code).toBe(1);
    expect(r.lines).toEqual([
      "ALIVE duty (pid 42)",
      "DEAD old (pid 9); check: check old",
      "ALIVE up (unit up.timer: active)",
      "DEAD down (unit down.service: inactive); check: check down",
      "ALIVE nudge (dori timer pr-nudge: pending)",
      "DEAD gone (dori timer nope: none); check: check gone",
      "NEXT 1 a",
      "NEXT 2 b",
      "NEXT 3 c",
      "HANDOFF_OK 6 watch(es), 3 dead",
    ]);
    writeFileSync(file, handoff({ watches: [watch("duty", { kind: "pid", pid: 42 })], next: ["a"] }));
    expect((await run(["check", file], d)).code).toBe(0);
    writeFileSync(file, "# 인계\n");
    expect((await run(["check", file], d)).lines[0]).toStartWith("HANDOFF_BAD section");
  });

  test("dori handoff save keeps a lane's handoff only when the form holds", async () => {
    const d = new World().deps();
    const file = join(d.store.root, "mine.md");
    writeFileSync(file, "# 인계\n## 끝난 일\n");
    await expect(run(["save", "lane-a", "--file", file], d)).rejects.toThrow(
      "not saved, the handoff form does not hold",
    );
    expect(existsSync(laneHandoffPath(d.store.root, "lane-a"))).toBe(false);
    await expect(run(["save", "../x", "--file", file], d)).rejects.toThrow("is not a lane key");
    writeFileSync(file, handoff({ watches: [], next: ["merge PR"] }));
    const r = await run(["save", "lane-a", "--file", file], d);
    expect(r.lines).toEqual([`HANDOFF_SAVED ${laneHandoffPath(d.store.root, "lane-a")}`]);
    expect(readFileSync(laneHandoffPath(d.store.root, "lane-a"), "utf8")).toBe(readFileSync(file, "utf8"));
  });

  test("a lead rotation asks for the form and starts the new lead by checking its watches first", async () => {
    const { w, d, lead } = setup();
    writeSession(d.store.root, { ref: "w1:p1", startedAt: w.clock - BASELINE_MS, tokens: 1, baseTokens: 0 });
    const procs = { kill: () => {}, alive: () => false, sleep: async () => {} };
    lead.screen = "~/x • 350K/1M (35.0%) (auto)\n";
    await leadRotationTick(d, procs);
    const asked = lead.received.at(-1)!;
    for (const s of HANDOFF_SECTIONS) expect(asked).toContain(s);
    const file = /(\/\S+\.md)/.exec(asked)![1]!;
    expect(asked).toContain(`${d.doriCmd} handoff check ${file}`);
    writeFileSync(file, HANDOFF_FORM);
    expect(await leadRotationTick(d, procs)).toMatchObject([{ action: "lead-rotated" }]);
    expect(lead.ran[0]).toContain(`handoff check ${file}`);
  });
});
