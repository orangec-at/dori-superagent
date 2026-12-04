import { createHash } from "node:crypto";
import { closeSync, openSync, readSync } from "node:fs";
import { resolve } from "node:path";
import { ASK_LIMITS, oneLine, readAsk } from "./asks.ts";
import { Refusal } from "./refusal.ts";

/** The approved thing: a label (a PR and its head, a file), and for a file its absolute path and sha256 (12 hex). */
export type AskTarget = { label: string; path?: string; sha256?: string };

/**
 * The first 12 hex characters of the file's sha256, read 1 MB at a time so a large video is never held whole; undefined
 * when nothing is at the path. Any other failure (a directory, no permission) is a Refusal naming it.
 */
function fileSha(path: string): string | undefined {
  let fd: number;
  try {
    fd = openSync(path, "r");
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw new Refusal(`cannot read ${path}: ${code ?? String(e)}`);
  }
  try {
    const hash = createHash("sha256");
    const buf = Buffer.alloc(1 << 20);
    for (let n = readSync(fd, buf); n > 0; n = readSync(fd, buf)) hash.update(buf.subarray(0, n));
    return hash.digest("hex").slice(0, 12);
  } catch (e) {
    throw new Refusal(`cannot read ${path}: ${(e as NodeJS.ErrnoException).code ?? String(e)}`);
  } finally {
    closeSync(fd);
  }
}

/**
 * The `--target` / `--target-file` pair as a target: a file is read now and kept as its absolute path and sha256; the
 * label defaults to the path. Undefined when neither is given; Refusal for a bad label or an unreadable file.
 */
export function parseTarget(label: string | undefined, path: string | undefined): AskTarget | undefined {
  if (label === undefined && path === undefined) return undefined;
  if (path === undefined) return { label: oneLine(label ?? "", "--target", ASK_LIMITS.target) };
  const abs = resolve(path);
  const sha256 = fileSha(abs);
  if (sha256 === undefined) throw new Refusal(`--target-file ${path} does not exist`);
  return { label: oneLine(label ?? abs, "--target", ASK_LIMITS.target), path: abs, sha256 };
}

export type TargetCheck =
  | { state: "same"; sha256: string; answer: string }
  | { state: "changed"; was: string; now: string }
  | { state: "missing"; path: string }
  | { state: "consumed"; at: number }
  | { state: "unanswered" };

/**
 * Whether the ask's approval may still be acted on: not already used (`consumed`), answered at all (`unanswered`),
 * then whether its target file is still the one approved. `same` carries the answer, so the caller can see it was a
 * yes. Refusal when there is no such ask or it has no file.
 */
export function checkTarget(home: string, id: string): TargetCheck {
  const ask = readAsk(home, id);
  if (!ask) throw new Refusal(`no ask ${id}`);
  const t = ask.target;
  if (t?.path === undefined || t.sha256 === undefined) throw new Refusal(`ask ${id} has no --target-file to check`);
  if (ask.consumedAt !== undefined) return { state: "consumed", at: ask.consumedAt };
  if (ask.answer === undefined) return { state: "unanswered" };
  const now = fileSha(t.path);
  if (now === undefined) return { state: "missing", path: t.path };
  return now === t.sha256
    ? { state: "same", sha256: now, answer: ask.answer }
    : { state: "changed", was: t.sha256, now };
}
