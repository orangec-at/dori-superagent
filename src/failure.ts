// What kind of failure a bot's run ended in, so each kind is handled its own way (docs/autopilot.md, "Failures"):
// `transient` (a dropped gateway or connection, a 5xx) is retried with growing pauses; `ratelimit` (rate or usage
// limit) is never retried but resumed after its reset; `fatal` (expired login, ImportError, a bad command) stops at
// once with its cause told to the lead. Anything else is `unknown` and keeps the autopilot's two-failures rule.
// Only the output's last TAIL_LINES lines are read: a failing tool prints its error last, while a bot's earlier lines
// may quote anything ("wrote 401 lines", an ENOENT it met and handled).

export type FailureKind = "transient" | "ratelimit" | "fatal" | "unknown";
export type Failure = { readonly kind: FailureKind; readonly resumeAt?: number };

/** Pauses before each retry of a transient failure: at most three retries, each pause longer. */
export const RETRY_DELAYS_MS = [30_000, 60_000, 120_000] as const;
/** Only a transient failure this soon after its start is retried: one in connecting, before the bot did any work. */
export const RETRY_WITHIN_MS = 60_000;
/** When a limit names no reset time, the run is resumed this long after it. */
export const DEFAULT_RESUME_MS = 3_600_000;
const MAX_RESUME_MS = 7 * 24 * 3_600_000;
const TAIL_LINES = 5;

/** An HTTP status only counts with a word that says it is one: `HTTP/1.1 429`, `status 401`, `error: 503`. */
const status = (codes: string): string =>
  `\\b(?:HTTP(?:\\/\\d(?:\\.\\d)?)?|status(?: code)?|error|code)[:\\s]+${codes}\\b`;

const RATE_LIMIT = new RegExp(`rate[- ]?limit|too many requests|usage limit|${status("429")}`, "i");
const FATAL = new RegExp(
  [
    "unauthori[sz]ed",
    status("40[13]"),
    "auth\\w* (?:expired|failed|required|error)",
    "(?:token|session|credentials?|login) (?:has |is )?(?:expired|invalid|revoked)",
    "not logged in",
    "log ?in again",
    "ImportError",
    "ModuleNotFoundError",
    "SyntaxError",
    "command not found",
    "No such file or directory",
    "could not run",
    "no key file",
    "ENOENT",
    "unknown (?:option|command|argument)",
    "invalid (?:option|argument)",
    "permission denied",
    "No space left",
    "ENOSPC",
    "Host key verification failed",
  ].join("|"),
  "i",
);
const TRANSIENT = new RegExp(
  [
    "gateway disconnected",
    "disconnected from (?:the )?gateway",
    "connect(?:ion)? (?:reset|refused|closed|lost|timed out|aborted)",
    "ECONNRESET",
    "ECONNREFUSED",
    "ETIMEDOUT",
    "EPIPE",
    "socket hang up",
    "network is unreachable",
    "temporarily unavailable",
    "overloaded",
    "bad gateway",
    "service unavailable",
    "gateway time-?out",
    "internal server error",
    status("5\\d\\d"),
  ].join("|"),
  "i",
);

const tail = (output: string): string[] =>
  output
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(-TAIL_LINES);

/**
 * The reset time a limit message names, else DEFAULT_RESUME_MS from now: an ISO time right after reset/resets/retry/
 * until, a `|<epoch>` (Claude's limit line), `in|after <n> <unit>` (a unit is required) or `Retry-After: <seconds>`.
 */
export function resumeAt(output: string, now: number): number {
  const iso =
    /\b(?:resets?|retry|until)\b\D{0,20}?(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2}))/i.exec(
      output,
    );
  const epoch = /\|(\d{10})\b/.exec(output);
  const rel = /\b(?:in|after)\s+(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/i.exec(output);
  const after = /\bretry-after:?\s*(\d+)\b/i.exec(output);
  const unit = (u: string): number => (/^h/i.test(u) ? 3_600_000 : /^m/i.test(u) ? 60_000 : 1000);
  const at = iso
    ? Date.parse(iso[1]!)
    : epoch
      ? Number(epoch[1]) * 1000
      : rel
        ? now + Number(rel[1]) * unit(rel[2]!)
        : after
          ? now + Number(after[1]) * 1000
          : Number.NaN;
  return at > now && at - now <= MAX_RESUME_MS ? at : now + DEFAULT_RESUME_MS;
}

/** Sorts a failed run by its last lines: a limit first, then a cause that needs fixing, then a passing hiccup. */
export function classifyFailure(output: string, now: number): Failure {
  const end = tail(output).join("\n");
  if (RATE_LIMIT.test(end)) return { kind: "ratelimit", resumeAt: resumeAt(end, now) };
  if (FATAL.test(end)) return { kind: "fatal" };
  if (TRANSIENT.test(end)) return { kind: "transient" };
  return { kind: "unknown" };
}

/** The line of the output's end that says what went wrong, cut to one short line for the lead. */
export function causeLine(output: string): string {
  const lines = tail(output);
  const hit = lines.find((l) => RATE_LIMIT.test(l) || FATAL.test(l) || TRANSIENT.test(l)) ?? lines.at(-1) ?? "";
  return hit.length > 160 ? `${hit.slice(0, 159)}…` : hit;
}
