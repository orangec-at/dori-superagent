import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Refusal } from "./refusal.ts";
import { KEY_RE } from "./store-types.ts";

/**
 * A decision the lead asks the operator on the phone board (`dori ask`). One JSON file per ask in DORI_HOME/asks/,
 * written like the other store records (tmp file + rename). `sent`: the board delivered an answer to the lead; the ask
 * stays open until the lead closes it with `dori ask close`. `answer` / `answeredAt`: the choice actually made (the
 * board's, or `ask close --answer`), so how often the recommendation is taken can be counted (`dori ask stats`).
 * `blocks`: the one piece of work that waits on the answer; when it opens with `<project>:<task id>`, the autopilot
 * holds that roadmap line while the ask is open and hands it to its bot first once answered (autopilot-waits.ts).
 * `target`: what an approval is for (`--target`, `--target-file`), so whoever acts on the answer can check the thing is
 * still the one approved (`dori ask check`). `consumedAt`: the approval was used (`ask close --consumed`).
 */
export type Ask = {
  id: string;
  question: string;
  options: { key: string; text: string }[];
  recommend?: string;
  link?: string;
  /** Who answers it; absent in files written before `--for`, read as jaeil (see `askFor`). */
  for?: AskFor;
  /** A short project label the board shows beside it. */
  project?: string;
  status: "open" | "closed";
  createdAt: number;
  closedAt?: number;
  sent?: { choice: string; at: number };
  blocks?: string;
  answer?: string;
  answeredAt?: number;
  target?: AskTarget;
  consumedAt?: number;
};

/** The approved thing: a label (a PR and its head, a file), and for a file its absolute path and sha256 (12 hex). */
export type AskTarget = { label: string; path?: string; sha256?: string };

export const ASK_LIMITS = {
  question: 500,
  option: 200,
  options: 6,
  link: 500,
  project: 40,
  blocks: 200,
  target: 200,
} as const;
/** The people an ask can wait on. Only jaeil answers on the board; bokyung answers on Slack and the lead closes it. */
export const ASK_FOR = ["jaeil", "bokyung"] as const;
export type AskFor = (typeof ASK_FOR)[number];
export const askFor = (a: Pick<Ask, "for">): AskFor => a.for ?? "jaeil";

/** The `--for` value: jaeil when absent. */
export function parseFor(v: string | undefined): AskFor {
  if (v === undefined) return "jaeil";
  const who = ASK_FOR.find((x) => x === v);
  if (!who) throw new Refusal(`--for must be one of ${ASK_FOR.join(", ")}, got ${v}`);
  return who;
}
const OPTION_KEY = /^[A-Z0-9]{1,3}$/;
/** Words `dori ask` reads as subcommands, so an ask can never be named after one. */
const SUBCOMMANDS = new Set(["check", "close", "list", "stats"]);

/** A one-line value of at most `max` characters, or a Refusal naming its flag. */
function oneLine(v: string, flag: string, max: number): string {
  const s = v.trim();
  if (!s || s.length > max || /[\r\n]/.test(s)) throw new Refusal(`${flag} must be 1-${max} characters on one line`);
  return s;
}

const dir = (home: string): string => join(home, "asks");
const file = (home: string, id: string): string => {
  if (!KEY_RE.test(id)) throw new Refusal(`ask id must match ${KEY_RE}`);
  return join(dir(home), `${id}.json`);
};

function save(home: string, ask: Ask): void {
  mkdirSync(dir(home), { recursive: true });
  const path = file(home, ask.id);
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(ask, null, 2)}\n`);
  renameSync(tmp, path);
}

export function readAsk(home: string, id: string): Ask | undefined {
  const path = file(home, id);
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Ask) : undefined;
}

/** Every ask, oldest first. A file that is not JSON is skipped, so one broken ask cannot take the board down. */
export function asks(home: string): Ask[] {
  if (!existsSync(dir(home))) return [];
  return readdirSync(dir(home))
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => {
      try {
        return [JSON.parse(readFileSync(join(dir(home), f), "utf8")) as Ask];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/** The first 12 hex characters of the file's sha256, or undefined when it cannot be read. */
function fileSha(path: string): string | undefined {
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 12);
  } catch {
    return undefined;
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
  if (sha256 === undefined) throw new Refusal(`--target-file ${path} cannot be read`);
  return { label: oneLine(label ?? abs, "--target", ASK_LIMITS.target), path: abs, sha256 };
}

export type TargetCheck =
  | { state: "same"; sha256: string }
  | { state: "changed"; was: string; now: string }
  | { state: "missing"; path: string };

/** Whether the ask's target file is still the one approved. Refusal when there is no such ask or it has no file. */
export function checkTarget(home: string, id: string): TargetCheck {
  const ask = readAsk(home, id);
  if (!ask) throw new Refusal(`no ask ${id}`);
  const t = ask.target;
  if (t?.path === undefined || t.sha256 === undefined) throw new Refusal(`ask ${id} has no --target-file to check`);
  const now = fileSha(t.path);
  if (now === undefined) return { state: "missing", path: t.path };
  return now === t.sha256 ? { state: "same", sha256: now } : { state: "changed", was: t.sha256, now };
}

/** Parses `--option A=text` values: a key of 1-3 capitals or digits, then the option text. */
export function parseOptions(values: readonly string[]): Ask["options"] {
  if (values.length < 1 || values.length > ASK_LIMITS.options)
    throw new Refusal(`give 1-${ASK_LIMITS.options} --option KEY=text`);
  const options = values.map((v) => {
    const at = v.indexOf("=");
    const key = v.slice(0, Math.max(at, 0)).trim();
    const text = v.slice(at + 1).trim();
    if (at < 0 || !OPTION_KEY.test(key)) throw new Refusal(`--option must be KEY=text with KEY like A or B2, got ${v}`);
    if (!text || text.length > ASK_LIMITS.option)
      throw new Refusal(`option ${key} text must be 1-${ASK_LIMITS.option} characters`);
    return { key, text };
  });
  if (new Set(options.map((o) => o.key)).size !== options.length) throw new Refusal("option keys must be unique");
  return options;
}

/** Registers (or replaces) an open ask. A replaced ask loses its `sent` mark: it is a new question. */
export function askAdd(
  home: string,
  id: string,
  o: {
    question: string;
    options: Ask["options"];
    recommend?: string;
    link?: string;
    for?: AskFor;
    project?: string;
    blocks?: string;
    target?: AskTarget;
    now: number;
  },
): Ask {
  if (SUBCOMMANDS.has(id)) throw new Refusal(`ask id "${id}" is a dori ask subcommand`);
  file(home, id);
  const question = o.question.trim();
  if (!question || question.length > ASK_LIMITS.question)
    throw new Refusal(`--question must be 1-${ASK_LIMITS.question} characters`);
  if (o.recommend !== undefined && !o.options.some((x) => x.key === o.recommend))
    throw new Refusal(
      `--recommend ${o.recommend} is not one of the options (${o.options.map((x) => x.key).join(", ")})`,
    );
  if (o.link !== undefined && (!/^https?:\/\/\S+$/.test(o.link) || o.link.length > ASK_LIMITS.link))
    throw new Refusal("--link must be an http(s) URL");
  const project = o.project === undefined ? undefined : oneLine(o.project, "--project", ASK_LIMITS.project);
  const blocks = o.blocks === undefined ? undefined : oneLine(o.blocks, "--blocks", ASK_LIMITS.blocks);
  const ask: Ask = {
    id,
    question,
    options: o.options,
    ...(o.recommend !== undefined ? { recommend: o.recommend } : {}),
    ...(o.link !== undefined ? { link: o.link } : {}),
    for: o.for ?? "jaeil",
    ...(project !== undefined ? { project } : {}),
    ...(blocks !== undefined ? { blocks } : {}),
    ...(o.target !== undefined ? { target: o.target } : {}),
    status: "open",
    createdAt: o.now,
  };
  save(home, ask);
  return ask;
}

/**
 * Closes the ask. `answer` (`--answer`: an option key or a short text) records what was chosen; without it the board's
 * answer, if any, stays. `consumed` (`--consumed`) marks the approval as used, once. A closed ask is only changed to
 * record an answer given now or its first consumed mark.
 */
export function askClose(home: string, id: string, now: number, answer?: string, consumed = false): Ask {
  const ask = readAsk(home, id);
  if (!ask) throw new Refusal(`no ask ${id}`);
  const chosen = answer === undefined ? undefined : oneLine(answer, "--answer", ASK_LIMITS.option);
  const consume = consumed && ask.consumedAt === undefined;
  if (ask.status === "closed" && chosen === undefined && !consume) return ask;
  const closed: Ask = {
    ...ask,
    status: "closed",
    closedAt: ask.closedAt ?? now,
    ...(chosen !== undefined && chosen !== ask.answer ? { answer: chosen, answeredAt: ask.answeredAt ?? now } : {}),
    ...(consume ? { consumedAt: now } : {}),
  };
  save(home, closed);
  return closed;
}

/** Marks the answer the board delivered. Refused for an unknown or closed ask, or a choice that is not an option. */
export function markSent(home: string, id: string, choice: string, now: number): Ask {
  const ask = openAsk(home, id, choice);
  const sent: Ask = { ...ask, sent: { choice, at: now }, answer: choice, answeredAt: now };
  save(home, sent);
  return sent;
}

/**
 * The open ask the board's choice answers; Refusal when there is none, it is not jaeil's (another person answers on
 * Slack), or the choice is not one of its options.
 */
export function openAsk(home: string, id: string, choice: string): Ask {
  const ask = KEY_RE.test(id) ? readAsk(home, id) : undefined;
  if (ask?.status !== "open") throw new Refusal(`no open ask ${id}`);
  if (askFor(ask) !== "jaeil") throw new Refusal(`${id} is for ${askFor(ask)}: answered on Slack, not the board`);
  if (!ask.options.some((o) => o.key === choice)) throw new Refusal(`${choice} is not an option of ${id}`);
  return ask;
}
