import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Refusal } from "./refusal.ts";

/**
 * The check on text about to leave this machine (`dori reply`, `dori doc add`, `dori delegate`, `dori guard text`). A
 * finding is the kind of secret and its line, never the value or a part of it: the finding is itself printed and logged.
 */
export type Finding = { readonly kind: string; readonly line: number };

/** Token shapes their issuers publish; each one starts where a word does, so a longer identifier never matches. */
const SHAPES: readonly (readonly [string, RegExp])[] = (
  [
    ["GitHub token", /(?:gh[pousr]_\w{20,}|github_pat_\w{20,})/],
    ["Slack token", /(?:xox[a-z]-[\w-]{10,}|xoxe\.xox[a-z]-[\w-]{10,}|xapp-[\w-]{10,})/],
    ["Slack webhook", /hooks\.slack\.com\/(?:services|workflows|triggers)\/\w+\/\S+/],
    ["Discord bot token", /[MNO][\w-]{22,30}\.[\w-]{6}\.[\w-]{27,}/],
    ["Discord webhook", /discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]{20,}/],
    ["AWS access key", /(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Za-z0-9])/],
    ["Anthropic key", /sk-ant-[\w-]{20,}/],
    ["OpenAI key", /sk-(?:(?:proj|svcacct|admin)-[\w-]{20,}|[A-Za-z0-9]{32,})/],
    ["Google key", /(?:AIza[\w-]{35}|GOCSPX-[\w-]{20,}|ya29\.[\w-]{20,}|1\/\/0[\w-]{30,})/],
    ["JWT", /eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]*/],
    ["private key", /-----BEGIN [A-Z0-9 ]*PRIVATE KEY/],
  ] as const
).map(([kind, re]) => [kind, new RegExp(`(?<![A-Za-z0-9_])${re.source}`)] as const);

const DATABASE_URL =
  /(?:postgres(?:ql)?|mysql|mariadb|mongodb|rediss?|amqps?|mssql|sqlserver|clickhouse)(?:\+\w+)?:\/\/[^\s:@/]*:(\S+)@/gi;

/** A path with a `<someone>-private` name in it, also with more after it (`sam-private-old`): a private repository. */
const PRIVATE_PATH = /[/\\][\w.-]*-private(?![A-Za-z0-9])|(?<![\w.-])[\w.-]+-private(?:[_.-][\w.-]*)?[/\\]/i;

/** The value is only looked at, not consumed: `--env=DB_PASSWORD=x` and `?a=1&access_token=x` hold a name in a value. */
const ASSIGNMENT =
  /(?<![A-Za-z0-9_])([A-Za-z][\w-]{0,80})(\s*=(?![=>])\s*)(?=("[^"]*"|'[^']*'|<[^>]*>|[^\s"'`]{1,300}))/g;

const SECRET_WORDS = new Set("TOKEN SECRET PASSWORD PASSWD PASSPHRASE CREDENTIAL CREDENTIALS COOKIE APIKEY".split(" "));
/** Before KEY in a lower-case name; an upper-case one (an env name) is secret after any word. */
const KEY_OWNERS = new Set("API PRIVATE ACCESS SECRET WEBHOOK AUTH ENCRYPTION SIGNING SERVICE MASTER".split(" "));
/** Last words that make the name about a secret instead of holding one: TOKEN_LIMIT, SECRET_NAME, KEY_ID. */
const ABOUT = new Set(
  "URL URI NAME FILE PATH DIR ID TTL LIMIT COUNT LENGTH LEN TYPE EXPIRY EXPIRES MAX MIN RE ENV".split(" "),
);

function secretName(name: string): boolean {
  const words = name
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .toUpperCase()
    .split(/[_-]/);
  if (ABOUT.has(words.at(-1)!) || words.includes("PUBLIC")) return false;
  const env = name === name.toUpperCase();
  return words.some(
    (w, i) =>
      SECRET_WORDS.has(w) ||
      (i > 0 && ((env && /^(?:PASS|PWD|KEY)$/.test(w)) || (w === "KEY" && KEY_OWNERS.has(words[i - 1]!)))),
  );
}

/** What stands in for a value: `...`, `<token>`, `$VAR`, `xxxx`, `your-token`, a read of the environment, Korean prose. */
const PLACEHOLDER =
  /^(?:<[^>]*>|\$[{(].*|\$\w+|%\w+%|\{\{.*|[.*x_-]+|value|changeme|example|placeholder|redacted|your[-_].*|true|false|null|none|undefined|(?:process\.env|import\.meta|os\.|env\.|Bun\.env|secrets\.).*|[^\x21-\x7e].*)?$/i;

function assignsSecret(line: string): boolean {
  for (const m of line.matchAll(ASSIGNMENT)) {
    const [, name, equals, raw] = m as unknown as [string, string, string, string];
    if (!secretName(name)) continue;
    const value = raw.replace(/^(["'])(.*)\1$/, "$2").replace(/[).,;:\]]+$/, "");
    if (value.length < 4 || PLACEHOLDER.test(value)) continue;
    // An env name, or a line that starts with the name, is a .env line. Any other lower-case name may be code or prose
    // (`token=next()`), so there the value must look like one.
    if (name === name.toUpperCase()) return true;
    if (equals !== "=" || /^[A-Za-z_][\w.]*\(/.test(value)) continue;
    if (/^\s*(?:export\s+)?$/.test(line.slice(0, m.index)) || (value.length >= 6 && /\d/.test(value))) return true;
  }
  return false;
}

const fold = (s: string): string => s.normalize("NFC").toLowerCase();

export function findSecrets(text: string, words: readonly string[] = []): Finding[] {
  const folded = words.map(fold);
  return text.split(/\r\n|\r|\n/).flatMap((line, i) => {
    const kinds = SHAPES.filter(([, re]) => re.test(line)).map(([kind]) => kind);
    if ([...line.matchAll(DATABASE_URL)].some((m) => !PLACEHOLDER.test(m[1]!)))
      kinds.push("database URL with password");
    if (assignsSecret(line)) kinds.push("secret name=value");
    if (PRIVATE_PATH.test(line)) kinds.push("private repository path");
    const lower = fold(line);
    if (folded.some((w) => lower.includes(w))) kinds.push("guard word");
    return kinds.map((kind) => ({ kind, line: i + 1 }));
  });
}

/** DORI_HOME/secrets/guard-words: this machine's own words, one per line; no file means none. */
function guardWords(home: string): string[] {
  const path = join(home, "secrets", "guard-words");
  if (!existsSync(path)) return [];
  if ((statSync(path).mode & 0o077) !== 0) throw new Refusal(`${path} is readable by others: run chmod 600 on it`);
  return readFileSync(path, "utf8")
    .split("\n")
    .map((w) => w.trim())
    .filter(Boolean);
}

/** Refuses when any part holds a secret; a part's name (`text`, `--title`) says where to look for the line. */
export function refuseSecrets(home: string, parts: Readonly<Record<string, string | undefined>>): void {
  const words = guardWords(home);
  const found = Object.entries(parts).flatMap(([part, text]) =>
    findSecrets(text ?? "", words).map((f) => `${part} line ${f.line}: ${f.kind}`),
  );
  if (found.length > 0)
    throw new GuardBlocked(
      `GUARD_BLOCKED not sent, remove the secret first (values are not shown): ${found.join("; ")}`,
    );
}

export class GuardBlocked extends Refusal {}

/** `dori guard text`: the text on stdin; GUARD_OK and exit 0, or GUARD_BLOCKED with kinds and lines and exit 1. */
export async function runGuard(home: string, x: string | undefined): Promise<number> {
  if (x !== "text" || process.stdin.isTTY) throw new Refusal("usage: dori guard text < message");
  try {
    refuseSecrets(home, { text: await Bun.stdin.text() });
  } catch (e) {
    if (!(e instanceof GuardBlocked)) throw e;
    console.error(e.message);
    return 1;
  }
  console.log("GUARD_OK");
  return 0;
}
