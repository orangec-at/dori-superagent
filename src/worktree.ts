import { existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { Args } from "./cli-args.ts";
import { need, one, USAGE } from "./cli-args.ts";
import { Refusal } from "./refusal.ts";
import type { Exec } from "./runtime/exec.ts";
import { KEY_RE } from "./store-types.ts";

const FETCH_MS = 60_000;

/** `git@github.com:o/r.git` or `https://github.com/o/r(.git)` -> `o/r`; any other host or a local path -> undefined. */
const ownerRepo = (url: string): string | undefined =>
  /github\.com[:/]([^/:]+\/[^/]+?)(?:\.git)?\/?$/.exec(url.trim())?.[1];

/**
 * Creates a lane worktree at `<repo parent>/<repo name>-worktrees/<key>` on a new branch with no upstream, so a bare
 * `git push` in the lane can never land on main or develop. Returns the `WORKTREE ...` line or `WORKTREE_REFUSED ...`.
 */
export async function addWorktree(
  exec: Exec,
  repo: string,
  key: string,
  o: { readonly branch?: string; readonly base?: string },
): Promise<{ readonly ok: boolean; readonly line: string }> {
  const refuse = (why: string) => ({ ok: false, line: `WORKTREE_REFUSED ${why}` });
  const git = (cwd: string, ...argv: string[]) => exec("git", ["-C", cwd, ...argv]);
  if (!KEY_RE.test(key)) return refuse(`bad key ${key} (lowercase letters, digits, -)`);
  const top = await git(resolve(repo), "rev-parse", "--show-toplevel");
  if (top.code !== 0) return refuse(`not a git repository: ${repo}`);
  const root = top.stdout.trim();
  const path = join(dirname(root), `${basename(root)}-worktrees`, key);
  const branch = o.branch ?? `lane/${key}`;
  if (existsSync(path)) return refuse(`path exists: ${path}`);
  if ((await git(root, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`)).code === 0)
    return refuse(`branch exists: ${branch}`);
  let base = o.base;
  if (base === undefined) {
    const head = await git(root, "symbolic-ref", "--short", "refs/remotes/origin/HEAD");
    if (head.code !== 0) return refuse("no base (give --base)");
    base = head.stdout.trim();
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const kill = (p: { kill(): void }) => {
    timedOut = true;
    p.kill();
  };
  const fetched = await exec("git", ["-C", root, "fetch", "-q", "origin"], {
    onSpawn: (p) => (timer = setTimeout(() => kill(p), FETCH_MS)),
  }).finally(() => clearTimeout(timer));
  if (timedOut) return refuse(`git fetch origin timed out after ${FETCH_MS / 1000}s`);
  if (fetched.code !== 0) return refuse(`git fetch origin failed: ${fetched.stderr.trim()}`);
  if ((await git(root, "rev-parse", "--verify", "--quiet", `refs/remotes/origin/${branch}`)).code === 0)
    return refuse(`branch exists on origin: ${branch}`);
  if ((await git(root, "rev-parse", "--verify", "--quiet", `${base}^{commit}`)).code !== 0)
    return refuse(`base not found: ${base}`);
  const added = await git(root, "worktree", "add", "--quiet", "--no-track", "-b", branch, path, base);
  if (added.code !== 0) return refuse(`git worktree add failed: ${added.stderr.trim()}`);
  const upstream = () => git(path, "rev-parse", "--abbrev-ref", `${branch}@{u}`);
  if ((await upstream()).code === 0) {
    await git(path, "branch", "--unset-upstream", branch);
    if ((await upstream()).code === 0) {
      await git(root, "worktree", "remove", "--force", path);
      await git(root, "branch", "-D", branch);
      return refuse(`upstream set on ${branch}`);
    }
  }
  const url = await git(root, "remote", "get-url", "origin");
  const pr = (url.code === 0 && ownerRepo(url.stdout)) || "unknown";
  return { ok: true, line: `WORKTREE ${path} branch=${branch} base=${base} upstream=none pr=${pr}` };
}

export async function runWorktree(exec: Exec, a: Args, sub: string | undefined): Promise<number> {
  if (sub !== "add") throw new Refusal(`unknown worktree command ${sub ?? ""}\n\n${USAGE}`);
  const opts = { branch: one(a, "branch"), base: one(a, "base") };
  const r = await addWorktree(exec, need(a.pos[2], "repository path"), need(a.pos[3], "lane key"), {
    ...(opts.branch === undefined ? {} : { branch: opts.branch }),
    ...(opts.base === undefined ? {} : { base: opts.base }),
  });
  (r.ok ? console.log : console.error)(r.line);
  return r.ok ? 0 : 1;
}
