import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { Refusal } from "./refusal.ts";

/**
 * DORI_HOME/ledger/YYYY-MM-DD.jsonl, the 장부 tab: one line per thing 재일 님 said, where the lead sent it and how far it
 * got. A file holds one KST day's lines; each JSON line is an event (`id`, `rev`, `at`, the fields it set), so the
 * entry is its events folded in order and the events are its 지나온 길. Only `dori ledger add|set` writes here.
 */
export const STATUSES = [
  ["new", "받음"],
  ["working", "진행 중"],
  ["waiting", "재일 님 확인 대기"],
  ["done", "끝"],
  ["dropped", "접음"],
] as const;
export type Status = (typeof STATUSES)[number][0];
/** One step of an entry's path: who moved it (the lead by hand, its lane, its bot's delegations) and when. */
export type Step = { at: string; status: Status; by: "lead" | "lane" | "bot"; note?: string };
export type Entry = {
  id: string;
  /** When it was said, the KST day the file is named by. */
  at: string;
  said: string;
  to: string;
  status: Status;
  result: string;
  links: string[];
  /** A lane key or a bot (`agent`, or `agent@<start ISO>` for one delegation) whose records move the status. */
  lane?: string;
  bot?: string;
  rev: number;
  path: Step[];
};
type Fields = Partial<Pick<Entry, "said" | "to" | "status" | "result" | "lane" | "bot">> & { link?: string };
type Event = Fields & { id: string; rev: number; at: string };

const KST = 9 * 3_600_000;
const SAID_MAX = 80;
const TEXT_MAX = 200;
const LINKS_MAX = 6;
const KEY = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const STATUS_OF = new Map<string, Status>(STATUSES.flatMap(([k, n]) => [[k, k] as const, [n, k] as const]));

const dir = (home: string): string => join(home, "ledger");
export const dayOf = (iso: string): string => new Date(Date.parse(iso) + KST).toISOString().slice(0, 10);

function events(home: string): Event[] {
  if (!existsSync(dir(home))) return [];
  return readdirSync(dir(home))
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f))
    .sort()
    .flatMap((f) =>
      readFileSync(join(dir(home), f), "utf8")
        .split("\n")
        .flatMap((l) => {
          try {
            const e = JSON.parse(l) as Event;
            const ok =
              typeof e.id === "string" &&
              typeof e.rev === "number" &&
              typeof e.at === "string" &&
              Number.isFinite(Date.parse(e.at)) &&
              (e.status === undefined || STATUS_OF.get(e.status) === e.status);
            return ok ? [e] : [];
          } catch {
            return [];
          }
        }),
    );
}

/** The entries as written by hand, the newest said first; a broken line is skipped. */
export function readLedger(home: string): Entry[] {
  const byId = new Map<string, Entry>();
  for (const e of events(home)) {
    const was = byId.get(e.id);
    // Two writers that read the same rev both append; only the first of them continues the line.
    if (e.rev !== (was?.rev ?? 0) + 1) continue;
    const base: Entry = was ?? {
      id: e.id,
      at: e.at,
      said: "",
      to: "",
      status: "new",
      result: "",
      links: [],
      rev: 0,
      path: [],
    };
    const { link, id: _, rev, at, ...set } = e;
    const next: Entry = { ...base, ...set, rev, links: link ? [...base.links, link] : base.links };
    if (!was || (e.status && e.status !== base.status))
      next.path = [...base.path, { at, status: next.status, by: "lead" }];
    byId.set(e.id, next);
  }
  return [...byId.values()].sort((a, b) => b.at.localeCompare(a.at));
}

const oneLine = (v: string): string => v.replace(/\s+/g, " ").trim();

/** `--status` in either form, `진행 중` or `working`; anything else is refused. */
export function statusOf(v: string): Status {
  const s = STATUS_OF.get(oneLine(v));
  if (!s) throw new Refusal(`unknown status ${v}: one of ${STATUSES.map(([k, n]) => `${k} (${n})`).join(", ")}`);
  return s;
}

function checked(f: Fields): Fields {
  const out: Fields = {};
  for (const [k, v] of Object.entries(f) as [keyof Fields, string | undefined][]) {
    if (v === undefined) continue;
    const t = oneLine(v);
    const max = k === "said" ? SAID_MAX : TEXT_MAX;
    if (t.length > max) throw new Refusal(`--${k} longer than ${max} characters: keep it to one short line`);
    if ((k === "lane" && t && !KEY.test(t)) || (k === "bot" && t && !KEY.test(t.split("@")[0] ?? "")))
      throw new Refusal(`--${k} ${t} is not a lane key or bot name`);
    (out as Record<string, string>)[k] = t;
  }
  return out;
}

function append(home: string, e: Event): void {
  appendFileSync(join(dir(home), `${dayOf(e.at)}.jsonl`), `${JSON.stringify(e)}\n`);
}

/** Runs a read-then-append under ledger/.lock, so two writers never take the same id or rev; a lock left over 10 s is stale. */
function locked<T>(home: string, write: () => T): T {
  mkdirSync(dir(home), { recursive: true });
  const lock = join(dir(home), ".lock");
  if (existsSync(lock) && Date.now() - statSync(lock).mtimeMs > 10_000) unlinkSync(lock);
  let fd: number;
  try {
    fd = openSync(lock, "wx");
  } catch {
    throw new Refusal("another dori ledger write is running: try again");
  }
  try {
    return write();
  } finally {
    closeSync(fd);
    unlinkSync(lock);
  }
}

/** Writes a line said at `at` and returns its id, `MMDD-NN` for the n-th line of that KST day. */
export function ledgerAdd(home: string, at: string, f: Fields): string {
  const c = checked(f);
  if (!c.said) throw new Refusal("missing what was said: dori ledger add <one short line>");
  const day = dayOf(at).slice(5).replace("-", "");
  return locked(home, () => {
    const n = readLedger(home).filter((e) => e.id.startsWith(`${day}-`)).length + 1;
    const id = `${day}-${String(n).padStart(2, "0")}`;
    append(home, { id, rev: 1, at, status: "new", ...c });
    return id;
  });
}

/** Changes a line; `rev`, when given, must still be its revision (another writer changed it in between: refused). */
export function ledgerSet(home: string, id: string, now: string, f: Fields, rev?: number): number {
  const c = checked(f);
  if (Object.keys(c).length === 0)
    throw new Refusal("nothing to set: give --status, --result, --to, --link, --lane or --bot");
  return locked(home, () => {
    const e = readLedger(home).find((x) => x.id === id);
    if (!e) throw new Refusal(`no ledger line ${id}`);
    if (rev !== undefined && rev !== e.rev)
      throw new Refusal(`conflict: ${id} is at rev ${e.rev}, not ${rev}; read it again`);
    if (c.link && e.links.length >= LINKS_MAX) throw new Refusal(`a line keeps at most ${LINKS_MAX} links`);
    append(home, { id, rev: e.rev + 1, at: now, ...c });
    return e.rev + 1;
  });
}
