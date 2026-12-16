import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { BASELINE_MS } from "../src/lead-rotate.ts";
import { writeSession } from "../src/lead-rotate-state.ts";
import { setup } from "./harness-setup.ts";

export const footer = (used: string) =>
  `${"─".repeat(20)}\n❯\n${"─".repeat(20)}\n~/workspace • main • ${used}/1M (35.0%) (auto)\n`;

export const BUSY = "Working... (esc to interrupt)\n";

/** `fresh`: the lead session is new to dori; otherwise it has been running for a while with a baseline of 0. */
export function rig(config: object = {}, fresh = false) {
  const s = setup();
  writeFileSync(
    join(s.d.store.root, "config.json"),
    JSON.stringify({ hooks: { onLeadRotation: ["notify", "{text}"] }, leadRotation: { notify: "each" }, ...config }),
  );
  if (!fresh)
    writeSession(s.d.store.root, { ref: "w1:p1", startedAt: s.w.clock - BASELINE_MS, tokens: 1, baseTokens: 0 });
  const notified: string[] = [];
  s.w.reviewer = (argv) => {
    notified.push(argv.join(" "));
    return { code: 0, stdout: "" };
  };
  const killed: number[] = [];
  const procs = { kill: (pid: number) => void killed.push(pid), alive: () => false, sleep: async () => {} };
  return { ...s, notified, killed, procs };
}

export const handoffFile = (text: string): string => /(\/\S+\.md)/.exec(text)?.[1] ?? "";
