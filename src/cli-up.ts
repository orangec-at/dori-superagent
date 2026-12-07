import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { costText, limitFor, loadBudgets } from "./budget.ts";
import { shq } from "./delivery.ts";
import { promptText, type Deps } from "./harness.ts";
import { ConfigError, readConfig } from "./hooks.ts";
import { refText } from "./refs.ts";
import { groupId } from "./runtime/group.ts";
import { openSession, type SessionRef } from "./runtime/types.ts";
import { RuntimeChoiceError } from "./runtime/select.ts";

/** What the two loop panes run; `dori self-update` types the same command back in after it stops the old process. */
export const LOOP_COMMANDS = {
  "duty-loop": (dori: string) => `${dori} duty --interval 60`,
  "hourly-loop": (dori: string) => `${dori} loop`,
} as const;

function renderPrompt(d: Deps, name: string): string {
  const dir = join(d.store.root, "prompts");
  mkdirSync(dir, { recursive: true });
  const src = promptText(name, d.store.root).replaceAll("{{dori}}", d.doriCmd);
  const out = join(dir, name);
  writeFileSync(out, src);
  return out;
}

/**
 * The agent command line every dori-opened session starts with. claude.ai connectors (Atlassian, Notion, Figma, Google
 * Drive, ...) put ~185K tokens of tool definitions into an interactive session the account has them on, so they are
 * turned off (`ENABLE_CLAUDEAI_MCP_SERVERS=false`, read by the Claude Code inside omo and by Claude Code itself) unless
 * `$DORI_HOME/config.json` sets `claudeaiConnectors: true`.
 */
export function agentLaunch(d: Deps): string {
  const config = readConfig(d.store.root);
  const on: unknown = config === undefined ? undefined : Reflect.get(config, "claudeaiConnectors");
  if (on !== undefined && typeof on !== "boolean")
    throw new ConfigError("config.json: claudeaiConnectors must be true or false");
  return on === true ? d.agentCmd : `ENABLE_CLAUDEAI_MCP_SERVERS=false ${d.agentCmd}`;
}

/** The agent command `dori up` runs with a role prompt. */
export const agentCommand = (d: Deps, name: string): string =>
  `${agentLaunch(d)} --append-system-prompt ${shq(renderPrompt(d, name))}`;

/** `leadModel` in `$DORI_HOME/config.json` (an agent `--model` value such as `provider/id`); undefined when unset. */
export function loadLeadModel(root: string): string | undefined {
  const config = readConfig(root);
  const v: unknown = config === undefined ? undefined : Reflect.get(config, "leadModel");
  if (v === undefined) return undefined;
  if (typeof v !== "string" || v.trim() === "")
    throw new ConfigError("config.json: leadModel must be a non-empty string");
  return v.trim();
}

/** The lead's command for `dori up` and the lead rotation (#8): the lead prompt, plus `--model` when `leadModel` is set. */
export function leadCommand(d: Deps): string {
  const model = loadLeadModel(d.store.root);
  const flag = model === undefined ? "" : ` --model ${shq(model)}`;
  return `${agentLaunch(d)}${flag} --append-system-prompt ${shq(renderPrompt(d, "lead.md"))}`;
}

/**
 * Opens lead, duty, the duty loop and the hourly loop on the selected runtime and registers all four roles. herdr: the
 * lead is a new workspace's root pane, duty a tab in it, the loops splits below duty. hc: four terminals labelled with
 * this home's group.
 */
export async function up(d: Deps, cwd: string): Promise<void> {
  const rt = d.runtimes.default;
  const env = { DORI_HOME: d.store.root };
  const agent = (name: string) => agentCommand(d, name);
  // herdr ignores the group of a workspace-root session and reports the new workspace as the lead ref's group.
  const lead = await openSession(
    rt,
    { name: "dori", role: "lead", container: "workspace-root", cwd, env: {}, group: groupId(d.store.root) },
    leadCommand(d),
  );
  d.store.setRole("lead", lead);
  const group = lead.group;
  const inGroup = group === undefined ? {} : { group };
  const duty = await openSession(
    rt,
    { name: "duty", role: "duty", container: "tab", cwd, env, ...inGroup },
    agent("duty.md"),
  );
  d.store.setRole("duty", duty);
  const loop = await openSession(
    rt,
    { name: "duty-loop", role: "duty-loop", container: "split-below", near: duty, cwd, env, ...inGroup },
    LOOP_COMMANDS["duty-loop"](d.doriCmd),
  );
  d.store.setRole("duty-loop", loop);
  const hourlyEnv = rt.kind === "herdr" && group !== undefined ? { ...env, HERDR_WORKSPACE_ID: group } : env;
  const hourly = await openSession(
    rt,
    { name: "hourly-loop", role: "hourly-loop", container: "split-below", near: loop, cwd, env: hourlyEnv, ...inGroup },
    LOOP_COMMANDS["hourly-loop"](d.doriCmd),
  );
  d.store.setRole("hourly-loop", hourly);
  console.log(
    `UP runtime=${rt.kind} lead=${refText(lead)} duty=${refText(duty)} loop=${refText(loop)} hourly=${refText(hourly)} home=${d.store.root}`,
  );
}

/** The runtime line first (a runtime that cannot be chosen is shown, not thrown; a bad setting still throws). */
function runtimeLine(d: Deps): string {
  try {
    const c = d.choice();
    return `RUNTIME ${c.kind} (from ${c.source})`;
  } catch (e) {
    if (e instanceof RuntimeChoiceError) return `RUNTIME unset: ${e.message}`;
    throw e;
  }
}

export function status(d: Deps): void {
  console.log(runtimeLine(d));
  const roles = d.store.roles();
  const show = (ref: SessionRef | undefined) => (ref ? refText(ref) : "-");
  console.log(
    `lead=${show(roles.lead)} duty=${show(roles.duty)} loop=${show(roles["duty-loop"])} hourly=${show(roles["hourly-loop"])} home=${d.store.root}`,
  );
  // A home registered before the loops had roles (#155) has none; self-update cannot restart a loop it cannot find.
  const missing = (Object.keys(LOOP_COMMANDS) as (keyof typeof LOOP_COMMANDS)[]).filter((r) => !roles[r]);
  if (missing.length) console.log(`ROLES not registered: ${missing.join(", ")} (dori role <role> <pane>)`);
  const budgets = loadBudgets(d.store.root);
  for (const l of d.store.lanes()) {
    const last = l.log.at(-1);
    const age = Math.round((d.now() - l.lastActivityAt) / 60_000);
    console.log(
      `${l.key.padEnd(24)} ${l.status.padEnd(8)} ${l.sessionRef.runtime.padEnd(5)} ${refText(l.sessionRef).padEnd(14)} active ${age}m ago  cost ${costText(l, limitFor(budgets, l.key))}  ${last ? `${last.kind}: ${last.text.slice(0, 60)}` : ""}${l.hold ? `  hold: ${l.hold.reason}` : ""}`,
    );
  }
}
