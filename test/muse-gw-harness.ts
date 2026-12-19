import { afterEach, beforeEach } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// scripts/muse/muse-gw and dori-muse-reply run against a throwaway HOME; `dori` and `dori-notify` are stubs there.
export const GW = join(import.meta.dir, "..", "scripts", "muse", "muse-gw");
export const REPLY = join(import.meta.dir, "..", "scripts", "muse", "dori-muse-reply");

let home = "";
export const museHome = () => home;
export const museEnv = () => ({ HOME: home, PATH: process.env["PATH"] ?? "/usr/bin:/bin" });

export function stub(path: string, body: string) {
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
}

/** Gives every test in the calling file a fresh throwaway HOME, removed afterwards. */
export function withMuseHome() {
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "muse-gw-"));
    mkdirSync(join(home, ".dori", "muse"), { recursive: true });
    mkdirSync(join(home, ".dori", "bin"), { recursive: true });
    mkdirSync(join(home, ".local", "bin"), { recursive: true });
    stub(join(home, ".dori", "bin", "dori-notify"), "exit 0");
    stub(join(home, ".local", "bin", "dori"), 'echo "SENT m1"');
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));
}

export async function run(cmd: string[]) {
  const p = Bun.spawn(cmd, { env: museEnv(), stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, code };
}

export const lastAudit = () => {
  const lines = readFileSync(join(home, ".dori", "muse", "audit.jsonl"), "utf8")
    .trim()
    .split("\n");
  return JSON.parse(lines.at(-1)!) as { cmd: string[]; outcome: string };
};
