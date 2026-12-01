import { beforeEach, expect } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Exec, spawnExec } from "../src/runtime/exec.ts";

export const KEY = "fake-key-not-real-0000";
export const HOST = "mac@mac-macmini";
export const GROK = {
  name: "grok-main",
  kind: "grokbot",
  host: HOST,
  profile: "",
  role: "research",
  description: "Grok",
};
export const NOW = Date.parse("2026-12-01T08:00:00Z");

type Hook = (req: Request) => Response | Promise<Response>;
const ok: Hook = () => new Response("", { status: 200 });
// The fake Grok Bot webhook: each test sets what it does with a request (by default: 200 and nothing written).
let hook = ok;
export const setHook = (h: Hook): void => {
  hook = h;
};
// One server for every test file that imports this module (bun shares it), so it is never stopped, only unref'd.
const server = Bun.serve({ port: 0, fetch: (req) => hook(req) });
server.unref();
beforeEach(() => {
  hook = ok;
  process.env["DORI_GROK_POLL_MS"] = "1";
});

/** A fake Mac mini home holding the key file, and a dori home whose agents.json lists `agents`. */
export function machine(agents: unknown[] = [GROK]) {
  const mac = mkdtempSync(join(tmpdir(), "dori-grok-mac-"));
  mkdirSync(join(mac, ".dori-grok"));
  writeFileSync(
    join(mac, ".dori-grok", "grok-main.env"),
    `GROK_WEBHOOK_URL="http://127.0.0.1:${server.port}/hook"\nGROK_WEBHOOK_KEY=${KEY}\n`,
  );
  const home = mkdtempSync(join(tmpdir(), "dori-grok-home-"));
  writeFileSync(join(home, "agents.json"), JSON.stringify(agents));
  const calls: string[][] = [];
  const after: { f: (script: string) => void } = { f: () => {} };
  // ssh is replaced by running its one command string in a local shell whose HOME is the fake Mac mini.
  const exec: Exec = async (cmd, argv, options) => {
    calls.push([cmd, ...argv]);
    expect([cmd, argv[0]]).toEqual(["ssh", HOST]);
    const r = await spawnExec("sh", ["-c", argv[1]!], { ...options, env: { ...process.env, HOME: mac } });
    after.f(argv[1]!);
    return r;
  };
  return { mac, home, calls, exec, after };
}

export type Seen = { auth: string | null; id: string; task: string; reply_path: string; file: string };

/** The webhook answers 200 and the bot writes `answer` to the reply_path it got (`~` is the fake Mac mini). */
export const answering =
  (mac: string, answer: string, seen: Seen[] = []): Hook =>
  async (req) => {
    const body = (await req.json()) as Omit<Seen, "auth" | "file">;
    const file = body.reply_path.replace(/^~/, mac);
    seen.push({ auth: req.headers.get("authorization"), ...body, file });
    writeFileSync(file, answer);
    return new Response("ok");
  };
