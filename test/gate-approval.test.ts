import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { main } from "../src/cli.ts";
import type { DiscordCall } from "../src/discord-api.ts";
import { mergeGate, review } from "../src/gate.ts";
import { setup } from "./harness-setup.ts";

describe("merge gate: a repo in merge.requireApproval", () => {
  const head = "a".repeat(40);
  const approval = "discord:100/200";
  const PUSHED = "2027-01-02T03:00:00Z";
  const message = {
    id: "200",
    content: "merge it\nplease",
    timestamp: "2027-01-02T03:05:00.000000+00:00",
    author: { id: "42", username: "sam" },
  };
  const push = (after: string, timestamp: string) => ({ after, timestamp, activity_type: "push" });

  async function world(merge: unknown = { requireApproval: ["Acme/App"], approvers: ["42"] }) {
    const { w, d } = setup();
    const gh = {
      url: "https://github.com/acme/app/pull/7",
      /** What the config's acme/app is called now; "" when it cannot be read. */
      present: "acme/app",
      activity: JSON.stringify([push(head, PUSHED), push("b".repeat(40), "2027-01-02T04:00:00Z")]),
    };
    w.gh = (argv) => {
      const ok = (v: unknown) => ({ code: 0, stdout: JSON.stringify(v) });
      if (argv[0] === "repo") {
        expect(argv).toEqual(["repo", "view", "acme/app", "--json", "nameWithOwner"]);
        return gh.present ? ok({ nameWithOwner: gh.present }) : { code: 1, stdout: "", stderr: "HTTP 502" };
      }
      if (argv[1] === "view" && argv.includes("headRefOid")) return ok({ headRefOid: head });
      if (argv[1] === "view")
        return ok({
          url: gh.url,
          headRefName: "feat/x",
          headRepository: { name: "app" },
          headRepositoryOwner: { login: "fork" },
        });
      if (argv[1] === "checks") return ok([{ name: "ci", bucket: "pass" }]);
      if (argv[1] === "merge") return { code: 0, stdout: "" };
      if (argv[1]?.includes("/activity?")) {
        expect(argv[1]).toBe("repos/fork/app/activity?ref=refs%2Fheads%2Ffeat%2Fx&per_page=100");
        return { code: gh.activity ? 0 : 1, stdout: gh.activity, stderr: "HTTP 404" };
      }
      return ok({ total_count: 0, workflow_runs: [] });
    };
    writeFileSync(join(d.store.root, "config.json"), JSON.stringify({ merge }));
    w.reviewer = () => ({ code: 0, stdout: "VERDICT: CLEAR" });
    await review(d, "acme/app#7");
    const merges = () => w.calls.filter((c) => c.cmd === "gh" && c.argv[1] === "merge").length;
    return { w, d, gh, merges, log: join(d.store.root, "merge-approvals.jsonl") };
  }
  const answers =
    (body: unknown, status = 200): DiscordCall =>
    async (path) => {
      expect(path).toBe("/channels/100/messages/200");
      return { status, body, retryAfter: 0 };
    };

  test("without --approval the merge and its dry run are refused, saying why and what to do", async () => {
    const { w, d, merges } = await world();
    for (const dryRun of [true, false]) {
      const refusal = mergeGate(d, "acme/app#7", { dryRun });
      await expect(refusal).rejects.toThrow("MERGE_REFUSED approval: acme/app merges only with a person's approval");
      await expect(refusal).rejects.toThrow("dori merge acme/app#7 --approval discord:<channel id>/<message id>");
    }
    await expect(main(["merge", "acme/app#7", "--dry-run"], d)).rejects.toThrow("MERGE_REFUSED approval");
    expect(merges()).toBe(0);
    expect(w.usage.filter((e) => e.name === "dori.merge_decided")).toEqual([
      { name: "dori.merge_decided", outcome: "approval_refused" },
    ]);
  });

  test("an approver's message after the push lets it merge; its words are printed and recorded", async () => {
    const { d, merges, log } = await world();
    const line = `APPROVAL discord:100/200 by=sam(42) at=2027-01-02T03:05:00.000Z text="merge it\\nplease"`;
    const discord = answers(message);
    expect(await mergeGate(d, "acme/app#7", { approval, discord, dryRun: true })).toBe(
      `MERGE_OK acme/app#7 head=${head} (dry run)\n${line}`,
    );
    expect(existsSync(log)).toBe(false);
    expect(await mergeGate(d, "acme/app#7", { approval, discord })).toBe(`MERGED acme/app#7 head=${head}\n${line}`);
    expect(merges()).toBe(1);
    expect(JSON.parse(readFileSync(log, "utf8"))).toMatchObject({
      pr: "acme/app#7",
      sha: head,
      approval: { source: approval, author: "sam", authorId: "42", text: message.content },
    });
  });

  test("a message that is not a person's approval of this head is refused", async () => {
    const { d, merges } = await world();
    const cases: [unknown, string][] = [
      [{ ...message, author: { id: "43", username: "eve" } }, "is not in config merge.approvers"],
      [{ ...message, author: { ...message.author, bot: true } }, "written by a bot"],
      [{ ...message, webhook_id: "42" }, "written by a bot"],
      [{ ...message, timestamp: PUSHED }, "is not newer than head"],
      [{ ...message, timestamp: "soon" }, "is not newer than head"],
      [{ ...message, content: " \n" }, "has no text"],
      [{ ...message, id: "201" }, "no such message"],
      [null, "no such message"],
    ];
    for (const [body, why] of cases)
      await expect(mergeGate(d, "acme/app#7", { approval, discord: answers(body) })).rejects.toThrow(why);
    expect(merges()).toBe(0);
  });

  test("whatever cannot be read refuses", async () => {
    const { d, gh, merges } = await world();
    const gone = mergeGate(d, "acme/app#7", { approval, discord: answers({ message: "Unknown Message" }, 404) });
    await expect(gone).rejects.toThrow("could not be read: Discord answered 404");
    const offline: DiscordCall = async () => {
      throw new Error("timed out");
    };
    await expect(mergeGate(d, "acme/app#7", { approval, discord: offline })).rejects.toThrow("timed out");
    await expect(mergeGate(d, "acme/app#7", { approval })).rejects.toThrow("no bot token");
    await expect(mergeGate(d, "acme/app#7", { approval: "200" })).rejects.toThrow("is not discord:");
    const discord = answers(message);
    for (const [activity, why] of [
      ["", "HTTP 404"],
      ["[]", "not in the branch's activity log"],
    ] as const) {
      gh.activity = activity;
      await expect(mergeGate(d, "acme/app#7", { approval, discord })).rejects.toThrow(why);
    }
    gh.url = "";
    await expect(mergeGate(d, "acme/app#7", { approval, discord })).rejects.toThrow("the PR could not be read");
    expect(merges()).toBe(0);
  });

  test("the head pushed again after the approval makes it an old one", async () => {
    const { d, gh } = await world();
    gh.activity = JSON.stringify([push(head, "2027-01-02T03:10:00Z"), push(head, PUSHED)]);
    await expect(mergeGate(d, "acme/app#7", { approval, discord: answers(message) })).rejects.toThrow(
      "pushed 2027-01-02T03:10:00.000Z",
    );
  });

  test("an approval does not replace the CLEAR receipt", async () => {
    const { d } = await world();
    d.store.clearReceipt("acme/app#7", head);
    await expect(mergeGate(d, "acme/app#7", { approval, discord: answers(message) })).rejects.toThrow(
      "no review receipt",
    );
  });

  test("a renamed repo is held to the rule by its old and its new name, whichever the config has", async () => {
    const { w, d, gh } = await world();
    const dry = (pr: string) => mergeGate(d, pr, { dryRun: true });
    await expect(dry("acme/old-app#7")).rejects.toThrow("MERGE_REFUSED approval: acme/app merges only");
    gh.url = "https://github.com/acme/New-App/pull/7";
    gh.present = "acme/New-App";
    for (const pr of ["acme/app#7", "acme/new-app#7"])
      await expect(dry(pr)).rejects.toThrow("MERGE_REFUSED approval: acme/new-app merges only");
    gh.url = "https://github.com/acme/tool/pull/7";
    await review(d, "acme/tool#7");
    expect(await dry("acme/tool#7")).toBe(`MERGE_OK acme/tool#7 head=${head} (dry run)`);
    gh.present = "";
    await expect(dry("acme/tool#7")).rejects.toThrow("merge.requireApproval could not be read: HTTP 502");
    expect(w.calls.some((c) => c.argv[1] === "merge")).toBe(false);
  });

  test("a rule that could never hold is a config error, and no approvers means nobody can approve", async () => {
    for (const [merge, why] of [
      [{ requireApproval: ["https://github.com/acme/app.git"] }, "merge.requireApproval must be an array of strings"],
      [{ requireApproval: ["acme/app"], approvers: [42] }, "merge.approvers must be an array of strings"],
      [null, "merge must be an object"],
    ] as const) {
      const { d } = await world({});
      writeFileSync(join(d.store.root, "config.json"), JSON.stringify({ merge }));
      await expect(mergeGate(d, "acme/app#7")).rejects.toThrow(why);
    }
    const { d } = await world({ requireApproval: ["acme/app"] });
    await expect(mergeGate(d, "acme/app#7", { approval, discord: answers(message) })).rejects.toThrow("lists nobody");
  });
});
