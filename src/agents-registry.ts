// The bots dori can hand work to: DORI_HOME/agents.json, read and checked.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Refusal } from "./refusal.ts";

/**
 * Where a Grok Bot's webhook key file and answer folder are on its host (`~/...` or absolute). The key file holds
 * GROK_WEBHOOK_URL= and GROK_WEBHOOK_KEY= lines and is only ever read on that host.
 */
export type GrokConfig = { readonly env: string; readonly outbox: string };

/**
 * A bot dori can hand work to: a hermes profile on this machine (empty host) or on another one reached over ssh, or
 * a Grok Bot (agents.json `"kind": "grokbot"`, then `grok` is set) reached through its routine's webhook.
 * `DORI_HOME/agents.json` lists them; `roles.json` stays for the pane roles (lead, duty).
 */
export type Agent = {
  readonly name: string;
  readonly host: string;
  readonly profile: string;
  readonly role: string;
  readonly description: string;
  /** A picture for the board: a path, absolute, `~/…` or relative to DORI_HOME (see board-avatars.ts). */
  readonly avatar?: string;
  readonly grok?: GrokConfig;
};

const WORD = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// An ssh destination: [user@]host. It never starts with "-", so ssh cannot read it as an option.
const HOST = /^(?:[A-Za-z0-9][A-Za-z0-9._-]*@)?[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** True for a `[user@]host` ssh may be given; anything else (an option, a space, a quote) must never reach ssh. */
export const isSshHost = (host: string): boolean => HOST.test(host);
// A path on the bot's host: `~/...` or absolute, plain characters only, no `..`.
const HOST_PATH = /^(?:~\/|\/)(?!.*\.\.)[A-Za-z0-9._/-]+$/;

export const agentsPath = (home: string): string => join(home, "agents.json");

/** The configured agents; none when agents.json does not exist. A malformed file is refused with what is wrong. */
export function loadAgents(home: string): Agent[] {
  const path = agentsPath(home);
  if (!existsSync(path)) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new Refusal(`${path} is not JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!Array.isArray(raw)) throw new Refusal(`${path} must be an array of {name, host, profile, role, description}`);
  return raw.map((entry: unknown, i): Agent => {
    const e = (entry ?? {}) as Record<string, unknown>;
    const field = (k: string): string => {
      const v = e[k] ?? "";
      if (typeof v !== "string") throw new Refusal(`${path} entry ${i}: ${k} must be a string`);
      return v;
    };
    const agent = {
      name: field("name"),
      host: field("host"),
      profile: field("profile"),
      role: field("role"),
      description: field("description"),
    };
    if (e["avatar"] !== undefined && typeof e["avatar"] !== "string")
      throw new Refusal(`${path} entry ${i}: avatar must be a string`);
    const kind = e["kind"] ?? "hermes";
    if (kind !== "hermes" && kind !== "grokbot")
      throw new Refusal(`${path} entry ${i}: kind must be hermes or grokbot`);
    if (!WORD.test(agent.name)) throw new Refusal(`${path} entry ${i}: name must match ${WORD}`);
    if (!(kind === "grokbot" && agent.profile === "") && !WORD.test(agent.profile))
      throw new Refusal(`${path} entry ${i}: profile must match ${WORD}`);
    if (agent.host !== "" && !HOST.test(agent.host))
      throw new Refusal(`${path} entry ${i}: host must be empty (this machine) or [user@]host`);
    const withAvatar =
      typeof e["avatar"] === "string" && e["avatar"] !== "" ? { ...agent, avatar: e["avatar"] } : agent;
    return kind === "grokbot"
      ? { ...withAvatar, grok: grokConfig(e["grok"], agent.name, `${path} entry ${i}`) }
      : withAvatar;
  });
}

/** A Grok Bot's paths: `grok.env` (default ~/.dori-grok/<name>.env) and `grok.outbox` (default ~/.dori-grok/outbox). */
function grokConfig(raw: unknown, name: string, where: string): GrokConfig {
  const g = (raw ?? {}) as Record<string, unknown>;
  const path = (k: string, fallback: string): string => {
    const v = g[k] ?? fallback;
    if (typeof v !== "string" || !HOST_PATH.test(v))
      throw new Refusal(`${where}: grok.${k} must be ~/... or an absolute path (letters, digits, . _ - /)`);
    return v.replace(/\/+$/, "");
  };
  return { env: path("env", `~/.dori-grok/${name}.env`), outbox: path("outbox", "~/.dori-grok/outbox") };
}
