import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { type DiscordCall, discordCall, loadDiscordEnv } from "./discord-api.ts";
import type { PrRef } from "./gate.ts";
import type { Deps } from "./harness.ts";
import type { MergeRules } from "./merge-config.ts";

/** The approval message as Discord returned it. Whether its words allow this PR is for a person to read. */
type Approval = {
  readonly source: string;
  readonly author: string;
  readonly authorId: string;
  readonly at: string;
  readonly text: string;
};

const SOURCE = /^discord:(\d+)\/(\d+)$/;

const field = (v: unknown, key: string): unknown =>
  typeof v === "object" && v !== null ? Reflect.get(v, key) : undefined;
const str = (v: unknown, key: string): string => {
  const s = field(v, key);
  return typeof s === "string" ? s : "";
};
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

async function ghJson(d: Deps, argv: readonly string[]): Promise<unknown> {
  const r = await d.exec("gh", argv);
  if (r.code !== 0) throw new Error(r.stderr.trim() || `gh exited ${r.code}`);
  return JSON.parse(r.stdout);
}

/**
 * When `sha` last became the head of the PR's branch, from the head repo's activity log: a commit's own dates are
 * written by whoever made it and say nothing about the push.
 */
async function pushedAt(d: Deps, view: unknown, sha: string): Promise<number> {
  const repo = `${str(field(view, "headRepositoryOwner"), "login")}/${str(field(view, "headRepository"), "name")}`;
  const ref = encodeURIComponent(`refs/heads/${str(view, "headRefName")}`);
  const log = await ghJson(d, ["api", `repos/${repo}/activity?ref=${ref}&per_page=100`]);
  const times = (Array.isArray(log) ? log : [])
    .filter((a) => str(a, "after") === sha)
    .map((a) => Date.parse(str(a, "timestamp")));
  const at = Math.max(...times);
  if (!Number.isFinite(at)) throw new Error("the push of this head is not in the branch's activity log");
  return at;
}

/**
 * Whether the rule names this repo. GitHub still answers to a renamed repo's old name, on the command line and in the
 * config alike, so the name given, the name in the PR's URL and each entry's present name all count.
 */
async function listed(d: Deps, entries: readonly string[], names: readonly string[]): Promise<boolean> {
  if (entries.some((e) => names.includes(e))) return true;
  for (const entry of entries) {
    const present = str(await ghJson(d, ["repo", "view", entry, "--json", "nameWithOwner"]), "nameWithOwner");
    if (!present) throw new Error(`gh gave no name for ${entry}`);
    if (names.includes(present.toLowerCase())) return true;
  }
  return false;
}

async function readMessage(call: DiscordCall, channel: string, message: string): Promise<unknown> {
  const r = await call(`/channels/${channel}/messages/${message}`);
  if (r.status !== 200) throw new Error(`Discord answered ${r.status}`);
  if (str(r.body, "id") !== message) throw new Error("Discord answered with no such message");
  return r.body;
}

function botCall(home: string): DiscordCall {
  const env = loadDiscordEnv(home);
  if (!env) throw new Error(`no bot token in ${join(home, "discord", "bot.env")}`);
  return discordCall(env.token);
}

/**
 * The approval rule of a repo in `merge.requireApproval`: `refused` says why the PR may not merge and what to do,
 * `approval` is the message that lets it, and neither means the repo needs none. Whatever cannot be read refuses.
 */
export async function checkApproval(
  d: Deps,
  pr: PrRef,
  sha: string,
  rules: MergeRules,
  given: string | undefined,
  discord?: DiscordCall,
): Promise<{ readonly refused?: string; readonly approval?: Approval }> {
  if (rules.requireApproval.length === 0) return {};
  const how = `ask an approver to approve ${pr.id} in Discord now, then run: dori merge ${pr.id} --approval discord:<channel id>/<message id>`;
  const refuse = (reason: string) => ({ refused: `approval: ${reason}; ${how}` });
  let view: unknown;
  let repo: string | undefined;
  try {
    const fields = "url,headRefName,headRepository,headRepositoryOwner";
    view = await ghJson(d, ["pr", "view", String(pr.number), "--repo", pr.repo, "--json", fields]);
    repo = /^https:\/\/[^/]+\/([^/]+\/[^/]+)\/pull\/\d+$/.exec(str(view, "url"))?.[1]?.toLowerCase();
    if (!repo) throw new Error("gh gave no PR url");
  } catch (e) {
    return refuse(`the PR could not be read: ${why(e)}`);
  }
  try {
    if (!(await listed(d, rules.requireApproval, [pr.repo.toLowerCase(), repo]))) return {};
  } catch (e) {
    return refuse(`a repo in config merge.requireApproval could not be read: ${why(e)}`);
  }
  if (given === undefined) return refuse(`${repo} merges only with a person's approval (config merge.requireApproval)`);
  const [, channel, id] = SOURCE.exec(given) ?? [];
  if (!channel || !id) return refuse(`${given} is not discord:<channel id>/<message id>`);
  if (rules.approvers.length === 0) return refuse("config merge.approvers lists nobody");
  let message: unknown;
  try {
    message = await readMessage(discord ?? botCall(d.store.root), channel, id);
  } catch (e) {
    return refuse(`the message ${given} could not be read: ${why(e)}`);
  }
  const author = field(message, "author");
  if (field(author, "bot") === true || field(message, "webhook_id") !== undefined)
    return refuse(`the message ${given} was written by a bot`);
  const authorId = str(author, "id");
  if (!rules.approvers.includes(authorId)) return refuse(`the author of ${given} is not in config merge.approvers`);
  const text = str(message, "content");
  if (!text.trim()) return refuse(`the message ${given} has no text`);
  let pushed: number;
  try {
    pushed = await pushedAt(d, view, sha);
  } catch (e) {
    return refuse(`when head ${sha.slice(0, 12)} was pushed could not be read: ${why(e)}`);
  }
  const at = Date.parse(str(message, "timestamp"));
  if (!(at > pushed))
    return refuse(
      `the message ${given} is not newer than head ${sha.slice(0, 12)}, pushed ${new Date(pushed).toISOString()}`,
    );
  return {
    approval: { source: given, author: str(author, "username"), authorId, at: new Date(at).toISOString(), text },
  };
}

/** The approval as one output line; the text is a JSON string, so a message of many lines stays on it. */
export const approvalLine = (a: Approval): string =>
  `APPROVAL ${a.source} by=${a.author}(${a.authorId}) at=${a.at} text=${JSON.stringify(a.text)}`;

/** One line of DORI_HOME/merge-approvals.jsonl, written before the merge so that no merge goes unrecorded. */
export function recordApproval(d: Deps, pr: PrRef, sha: string, a: Approval): void {
  const line = { at: new Date(d.now()).toISOString(), pr: pr.id, sha, approval: a };
  appendFileSync(join(d.store.root, "merge-approvals.jsonl"), `${JSON.stringify(line)}\n`, { mode: 0o600 });
}
