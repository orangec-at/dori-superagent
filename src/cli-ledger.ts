import { type Args, need, one, USAGE } from "./cli-args.ts";
import type { Deps } from "./harness.ts";
import { dayOf, ledgerAdd, ledgerSet, STATUSES, statusOf } from "./ledger.ts";
import { ledgerView } from "./ledger-auto.ts";
import { Refusal } from "./refusal.ts";

const KST = 9 * 3_600_000;
const LABEL = new Map<string, string>(STATUSES);

/** `--at HH:MM` is that minute of today in KST (a line written down later); no `--at` is now. */
function atOf(a: Args, now: number): string {
  const v = one(a, "at");
  if (v === undefined) return new Date(now).toISOString();
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v);
  if (!m) throw new Refusal("--at must be HH:MM (KST, today)");
  const at = Date.parse(`${dayOf(new Date(now).toISOString())}T${m[1]}:${m[2]}:00Z`) - KST;
  if (at > now) throw new Refusal(`--at ${v} is later than now`);
  return new Date(at).toISOString();
}

const fields = (a: Args) => {
  const status = one(a, "status");
  if ((a.flags.get("link")?.length ?? 0) > 1)
    throw new Refusal("one --link at a time: run ledger set again for the next");
  const pick = (k: string) => (one(a, k) !== undefined ? { [k]: one(a, k) } : {});
  return {
    ...pick("to"),
    ...pick("result"),
    ...pick("link"),
    ...pick("lane"),
    ...pick("bot"),
    ...(status !== undefined ? { status: statusOf(status) } : {}),
  };
};

/**
 * `dori ledger add <what was said> [--to WHERE] [--lane KEY] [--bot AGENT[@START]] [--status S] [--result R] [--link L]
 * [--at HH:MM]` prints `LEDGER <id> rev=1`; `dori ledger set <id> [--rev N] [same flags]` prints the new rev;
 * `dori ledger list` prints one line per entry with the status its lane or bot gives it.
 */
export function runLedger(d: Deps, a: Args, x: string | undefined): number {
  const home = d.store.root;
  if (x === "add") {
    const said = a.pos.slice(2).join(" ");
    const id = ledgerAdd(home, atOf(a, d.now()), { said, ...fields(a) });
    console.log(`LEDGER ${id} rev=1`);
    return 0;
  }
  if (x === "set") {
    const id = need(a.pos[2], "ledger id");
    const r = one(a, "rev");
    if (r !== undefined && !/^\d+$/.test(r)) throw new Refusal("--rev must be a number");
    const rev = ledgerSet(
      home,
      id,
      new Date(d.now()).toISOString(),
      fields(a),
      r === undefined ? undefined : Number(r),
    );
    console.log(`LEDGER ${id} rev=${rev}`);
    return 0;
  }
  if (x !== "list") throw new Refusal(`unknown ledger command ${x ?? ""}\n\n${USAGE}`);
  const all = ledgerView(home);
  if (all.length === 0) console.log("NO_LEDGER");
  for (const e of all) {
    const t = new Date(Date.parse(e.at) + KST).toISOString().slice(5, 16).replace("T", " ");
    console.log(`${e.id} rev=${e.rev} ${t} [${LABEL.get(e.status)}] ${e.said}${e.to ? ` -> ${e.to}` : ""}`);
  }
  return 0;
}
