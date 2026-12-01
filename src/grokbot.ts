import { randomBytes } from "node:crypto";
import type { GrokConfig } from "./agents.ts";
import { shq } from "./delivery.ts";
import { type Exec, type ExecResult, onHost } from "./runtime/exec.ts";

/**
 * A Grok Bot (xAI) reached through the official route only: its routine's webhook trigger in, a file the bot writes on
 * its host out. Every command runs on the bot's host (one `sh -c` or ssh call each), so the webhook key is read and
 * sent there and never reaches this machine's argv, logs or output; only the HTTP status comes back.
 */

/** How often the answer file is looked at while a Grok Bot works: DORI_GROK_POLL_MS, default 5 seconds. */
export const grokPollMs = (): number => Number(process.env["DORI_GROK_POLL_MS"]) || 5000;

/** `~/x` becomes `"$HOME"/'x'` for the host's shell; an absolute path is just quoted. */
export const hostPath = (p: string): string => (p.startsWith("~/") ? `"$HOME"/${shq(p.slice(2))}` : shq(p));

/** One request's id, also its answer file's name: `d-<UTC yyyymmddhhmmss>-<6 hex>`. */
export const grokId = (now: number): string =>
  `d-${new Date(now).toISOString().replace(/\D/g, "").slice(0, 14)}-${randomBytes(3).toString("hex")}`;

/**
 * The host script that POSTs `body` to the webhook in g.env. The key reaches curl on stdin (`-H @-`), never an argv;
 * curl's own messages are dropped (they can name the URL), so the script prints only the HTTP status (000 when no
 * answer came). A missing key file or line exits 3 with a message that names the file, not its contents.
 */
export function postScript(g: GrokConfig, body: string): string {
  const line = (k: string) => `$(grep -m1 '^${k}=' "$f" | cut -d= -f2- | tr -d "\\"'\\r")`;
  return [
    `f=${hostPath(g.env)}`,
    `[ -r "$f" ] || { echo ${shq(`no key file ${g.env}`)} >&2; exit 3; }`,
    `u=${line("GROK_WEBHOOK_URL")}`,
    `k=${line("GROK_WEBHOOK_KEY")}`,
    `[ -n "$u" ] && [ -n "$k" ] || { echo ${shq(`GROK_WEBHOOK_URL or GROK_WEBHOOK_KEY missing in ${g.env}`)} >&2; exit 3; }`,
    `mkdir -p ${hostPath(g.outbox)}`,
    `printf 'Authorization: Bearer %s\\n' "$k" | curl -sS -o /dev/null -w '%{http_code}' -m 30 -X POST -H @- -H 'Content-Type: application/json' --data-binary ${shq(body)} "$u" 2>/dev/null`,
  ].join("\n");
}

/** Prints the answer file's size in bytes, or `-` while it does not exist. */
const sizeScript = (file: string): string => `f=${hostPath(file)}; if [ -f "$f" ]; then wc -c < "$f"; else echo -; fi`;

/** Prints the answer and moves it to the outbox's done/ (kept, never deleted). */
const takeScript = (g: GrokConfig, file: string): string =>
  `f=${hostPath(file)}; cat "$f" && mkdir -p ${hostPath(`${g.outbox}/done`)} && mv -f "$f" ${hostPath(`${g.outbox}/done`)}/`;

/**
 * Sends `text` to the Grok Bot and waits for its answer: POST {id, task, reply_path}; anything but HTTP 200 fails at
 * once with the status alone. After a 200 the answer file is read once it exists and has the same size on two looks in
 * a row (the bot may still be writing). `stop` ends the wait (the caller's timeout); the file is then left in place.
 */
export function grokRun(
  exec: Exec,
  host: string,
  g: GrokConfig,
  text: string,
  at: number,
  pollMs: number,
): { run: Promise<ExecResult>; stop: () => void } {
  let stopped = false;
  let proc: { kill(): void } | undefined;
  const opts = { onSpawn: (p: { kill(): void }) => (proc = p) };
  const fail = (stderr: string): ExecResult => ({ code: 1, stdout: "", stderr });
  const run = (async (): Promise<ExecResult> => {
    const id = grokId(at);
    const reply = `${g.outbox}/${id}.md`;
    const post = await onHost(exec, host, postScript(g, JSON.stringify({ id, task: text, reply_path: reply })), opts);
    const status = post.stdout.trim();
    if (/^\d{3}$/.test(status) && status !== "200") return fail(`webhook HTTP ${status}`);
    if (status !== "200") return fail(post.stderr.trim() || `webhook not sent (exit ${post.code})`);
    let last = "";
    while (!stopped) {
      await Bun.sleep(pollMs);
      if (stopped) break;
      const size = (await onHost(exec, host, sizeScript(reply), opts)).stdout.trim();
      if (/^\d+$/.test(size) && size === last) return onHost(exec, host, takeScript(g, reply), opts);
      last = size;
    }
    return fail("stopped");
  })().catch((e: unknown): ExecResult => fail(`could not run ${host === "" ? "sh" : "ssh"}: ${String(e)}`));
  return {
    run,
    stop: () => {
      stopped = true;
      proc?.kill();
    },
  };
}
