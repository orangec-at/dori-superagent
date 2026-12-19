import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "../src/cli-args.ts";
import { Refusal } from "../src/refusal.ts";
import { spawnExec } from "../src/runtime/exec.ts";
import { addWorktree, runWorktree } from "../src/worktree.ts";
import { sh } from "./self-update-git.ts";

const roots: string[] = [];
afterAll(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

async function world(): Promise<{ clone: string; parent: string }> {
  // realpath: macOS's tmpdir is under /var, a symlink to /private/var, and git reports the resolved path.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "dori-worktree-")));
  roots.push(root);
  const origin = join(root, "origin.git");
  const seed = join(root, "seed");
  await sh(root, "git", "init", "--quiet", "--bare", "--initial-branch=main", origin);
  await sh(root, "git", "init", "--quiet", "--initial-branch=main", seed);
  writeFileSync(join(seed, "a.txt"), "a\n");
  await sh(seed, "git", "add", ".");
  await sh(seed, "git", "commit", "--quiet", "-m", "seed");
  await sh(seed, "git", "branch", "develop");
  await sh(seed, "git", "remote", "add", "origin", origin);
  await sh(seed, "git", "push", "--quiet", "origin", "main", "develop");
  const clone = join(root, "clone");
  await sh(root, "git", "clone", "--quiet", origin, clone);
  return { clone, parent: join(root, "clone-worktrees") };
}

const hasUpstream = async (cwd: string, branch: string) =>
  (await spawnExec("git", ["-C", cwd, "rev-parse", "--abbrev-ref", `${branch}@{u}`])).code === 0;

test("a new lane worktree has no upstream and leaves the main clone untouched", async () => {
  const { clone, parent } = await world();
  const before = await sh(clone, "git", "status", "--porcelain");
  const r = await addWorktree(spawnExec, clone, "k1", {});
  expect(r.ok).toBe(true);
  expect(r.line).toContain("upstream=none");
  expect(r.line).toBe(`WORKTREE ${join(parent, "k1")} branch=lane/k1 base=origin/main upstream=none pr=unknown`);
  expect(await hasUpstream(join(parent, "k1"), "lane/k1")).toBe(false);
  expect(await sh(clone, "git", "status", "--porcelain")).toBe(before);
  expect(await sh(clone, "git", "branch", "--show-current")).toBe("main");
});

test("branch.autoSetupMerge=always still ends with no upstream", async () => {
  const { clone, parent } = await world();
  await sh(clone, "git", "config", "branch.autoSetupMerge", "always");
  const r = await addWorktree(spawnExec, clone, "k2", { branch: "feat/k2" });
  expect(r.ok).toBe(true);
  expect(await hasUpstream(join(parent, "k2"), "feat/k2")).toBe(false);
});

test("without --base the branch starts from origin/HEAD", async () => {
  const { clone } = await world();
  await sh(clone, "git", "remote", "set-head", "origin", "develop");
  const r = await addWorktree(spawnExec, clone, "k3", {});
  expect(r.line).toContain("base=origin/develop");
});

test("the same key twice is refused and the first worktree stays", async () => {
  const { clone, parent } = await world();
  expect((await addWorktree(spawnExec, clone, "k4", {})).ok).toBe(true);
  const again = await addWorktree(spawnExec, clone, "k4", {});
  expect(again.ok).toBe(false);
  expect(again.line).toStartWith("WORKTREE_REFUSED");
  expect(await sh(join(parent, "k4"), "git", "branch", "--show-current")).toBe("lane/k4");
});

test("a --branch that exists on origin is refused, so a bare push cannot reach it", async () => {
  const { clone, parent } = await world();
  const r = await addWorktree(spawnExec, clone, "k6", { branch: "develop" });
  expect(r.line).toBe("WORKTREE_REFUSED branch exists on origin: develop");
  expect(existsSync(parent)).toBe(false);
  expect(await sh(clone, "git", "branch", "--list", "develop")).toBe("");
});

test("an explicit --base is used; a local branch, a bad key or an unknown base is refused", async () => {
  const { clone, parent } = await world();
  expect((await addWorktree(spawnExec, clone, "k7", { base: "origin/develop" })).line).toContain("base=origin/develop");
  await sh(clone, "git", "branch", "lane/k8");
  expect((await addWorktree(spawnExec, clone, "k8", {})).line).toBe("WORKTREE_REFUSED branch exists: lane/k8");
  expect((await addWorktree(spawnExec, clone, "K9", {})).line).toStartWith("WORKTREE_REFUSED bad key");
  expect((await addWorktree(spawnExec, clone, "k10", { base: "origin/nope" })).line).toBe(
    "WORKTREE_REFUSED base not found: origin/nope",
  );
  expect(existsSync(join(parent, "k8")) || existsSync(join(parent, "k10"))).toBe(false);
});

test("the CLI exits 0 or 1 on the result and refuses an unknown subcommand", async () => {
  const { clone } = await world();
  expect(await runWorktree(spawnExec, parse(["worktree", "add", clone, "k11"]), "add")).toBe(0);
  expect(await runWorktree(spawnExec, parse(["worktree", "add", clone, "k11"]), "add")).toBe(1);
  await expect(runWorktree(spawnExec, parse(["worktree"]), undefined)).rejects.toBeInstanceOf(Refusal);
});

test("no origin/HEAD and no --base is refused with nothing created", async () => {
  const { clone, parent } = await world();
  await sh(clone, "git", "remote", "set-head", "origin", "-d");
  const r = await addWorktree(spawnExec, clone, "k5", {});
  expect(r.line).toBe("WORKTREE_REFUSED no base (give --base)");
  expect(existsSync(parent)).toBe(false);
  expect(await sh(clone, "git", "branch", "--list", "lane/k5")).toBe("");
});
