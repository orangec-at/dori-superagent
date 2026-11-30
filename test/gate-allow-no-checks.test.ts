import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { mergeGate, review } from "../src/gate.ts";
import type { World } from "./fake.ts";
import { setup } from "./harness-setup.ts";

describe("merge.allowNoChecks", () => {
  const head = "a".repeat(40);
  type Runs = { workflow_runs: unknown[] } | { fail: string };
  function gh(w: World, checks: unknown[], runs: Runs = { workflow_runs: [] }) {
    w.gh = (argv) => {
      if (argv[1] === "view") return { code: 0, stdout: JSON.stringify({ headRefOid: head }) };
      if (argv[1] === "checks") return { code: 0, stdout: JSON.stringify(checks) };
      if (argv[1] === "merge") return { code: 0, stdout: "" };
      if (argv[0] === "api") {
        if ("fail" in runs) return { code: 1, stdout: "", stderr: runs.fail };
        const { workflow_runs } = runs;
        return { code: 0, stdout: JSON.stringify({ total_count: workflow_runs.length, workflow_runs }) };
      }
      return { code: 1, stdout: "" };
    };
  }

  test("merge.allowNoChecks lets a listed repo merge with no checks at all, pinned to a CLEAR head; nothing else changes", async () => {
    const { w, d } = setup();
    const config = (merge: unknown) => writeFileSync(join(d.store.root, "config.json"), JSON.stringify({ merge }));
    const noChecks = () => {
      gh(w, []);
      const base = w.gh;
      w.gh = (argv) =>
        argv[1] === "checks" ? { code: 1, stdout: "", stderr: "no checks reported on the 'feat' branch" } : base(argv);
    };
    noChecks();
    config({ allowNoChecks: ["o/r"] });
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("no review receipt");
    d.store.saveReceipt({ pr: "o/r#7", sha: "b".repeat(40), verdict: "CLEAR", model: "m", at: d.now(), summary: "" });
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("no review receipt at head");
    w.reviewer = () => ({ code: 0, stdout: "VERDICT: CLEAR" });
    await review(d, "o/r#7");
    expect(await mergeGate(d, "o/r#7", { dryRun: true })).toBe(
      `MERGE_OK o/r#7 head=${head} (dry run) (no checks: allowed by config merge.allowNoChecks)`,
    );
    expect(await mergeGate(d, "o/r#7")).toBe(
      `MERGED o/r#7 head=${head} (no checks: allowed by config merge.allowNoChecks)`,
    );
    expect(w.calls.at(-1)!.argv).toEqual([
      "pr",
      "merge",
      "7",
      "--repo",
      "o/r",
      "--squash",
      "--match-head-commit",
      head,
    ]);
    gh(w, [{ name: "test", bucket: "fail" }]);
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("test=fail");
    gh(w, [{ name: "test", bucket: "skipping" }]);
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("every check was skipped");
    w.gh = (argv) =>
      argv[1] === "view"
        ? { code: 0, stdout: JSON.stringify({ headRefOid: head }) }
        : { code: 1, stdout: "", stderr: "HTTP 502" };
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("never green");
    noChecks();
    config({ allowNoChecks: ["o/other"] });
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("never green");
    config({});
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("never green");
    config({ allowNoChecks: "o/r" });
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("merge.allowNoChecks must be an array of strings");
    config({ allowNoChecks: ["o/r", 3] });
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("merge.allowNoChecks must be an array of strings");
    config(["o/r"]);
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("merge must be an object");
  });

  test("merge.allowNoChecks also lets through gh's exit 0 + [] form", async () => {
    const { w, d } = setup();
    writeFileSync(join(d.store.root, "config.json"), JSON.stringify({ merge: { allowNoChecks: ["o/r"] } }));
    gh(w, []);
    w.reviewer = () => ({ code: 0, stdout: "VERDICT: CLEAR" });
    await review(d, "o/r#7");
    expect(await mergeGate(d, "o/r#7")).toBe(
      `MERGED o/r#7 head=${head} (no checks: allowed by config merge.allowNoChecks)`,
    );
    expect(w.usage.filter((e) => e.name === "dori.merge_decided")).toEqual([
      { name: "dori.merge_decided", outcome: "merged" },
    ]);
  });

  test("merge.allowNoChecks matches owner/repo without case, as GitHub does", async () => {
    const { w, d } = setup();
    writeFileSync(join(d.store.root, "config.json"), JSON.stringify({ merge: { allowNoChecks: ["Orangec-At/R"] } }));
    gh(w, []);
    w.reviewer = () => ({ code: 0, stdout: "VERDICT: CLEAR" });
    await review(d, "orangec-at/r#7");
    expect(await mergeGate(d, "orangec-at/r#7", { dryRun: true })).toBe(
      `MERGE_OK orangec-at/r#7 head=${head} (dry run) (no checks: allowed by config merge.allowNoChecks)`,
    );
    gh(w, [{ name: "test", bucket: "pending" }]);
    await expect(mergeGate(d, "orangec-at/r#7")).rejects.toThrow("test=pending");
  });

  test("merge.allowNoChecks still refuses a pending or red pull_request workflow, or one it cannot read", async () => {
    const { w, d } = setup();
    writeFileSync(join(d.store.root, "config.json"), JSON.stringify({ merge: { allowNoChecks: ["o/r"] } }));
    gh(w, []);
    w.reviewer = () => ({ code: 0, stdout: "VERDICT: CLEAR" });
    await review(d, "o/r#7");
    const run = (id: number, status: string, conclusion: string | null) => ({
      id,
      workflow_id: 1,
      name: "ci",
      head_sha: head,
      event: "pull_request",
      status,
      conclusion,
    });
    gh(w, [], { workflow_runs: [run(1, "completed", "action_required")] });
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("pull_request workflow run(s) not green at head");
    gh(w, [], { workflow_runs: [run(2, "in_progress", null)] });
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("ci=in_progress");
    gh(w, [], { workflow_runs: [run(3, "completed", "failure")] });
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("ci=failure");
    gh(w, [], { fail: "HTTP 403" });
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("could not be read: HTTP 403");
    gh(w, [], { workflow_runs: [run(3, "completed", "failure"), run(4, "completed", "success")] });
    expect(await mergeGate(d, "o/r#7")).toBe(
      `MERGED o/r#7 head=${head} (no checks: allowed by config merge.allowNoChecks)`,
    );
    expect(
      w.usage.filter((e) => e.name === "dori.merge_decided").map((e) => (e as { outcome: string }).outcome),
    ).toEqual(["workflow_pending", "workflow_pending", "workflow_pending", "workflow_status_unknown", "merged"]);
  });
});
