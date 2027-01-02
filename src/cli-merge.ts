import { type Args, need, one } from "./cli-args.ts";
import { mergeGate, parsePr } from "./gate.ts";
import type { Deps } from "./harness.ts";
import { afterMerge } from "./self-update-run.ts";

/** `dori merge <owner/repo#N> [--approval discord:<channel id>/<message id>] [--dry-run]`. */
export async function runMerge(d: Deps, a: Args, x: string | undefined): Promise<number> {
  const pr = need(x, "PR");
  const dryRun = one(a, "dry-run") === "true";
  console.log(await mergeGate(d, pr, { dryRun, approval: one(a, "approval") }));
  // A merge into dori's own repo is new code for this checkout: start the self-update in the background.
  const started = dryRun ? undefined : await afterMerge(d, parsePr(pr).repo);
  if (started !== undefined) console.log(started);
  return 0;
}
