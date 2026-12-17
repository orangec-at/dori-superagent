import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { esc } from "./board-thread-html.ts";

export type QuotaWindow = { label: string; used: number | null; resetsAt: string | null };
export type QuotaAccount = { id: string; name: string; windows: QuotaWindow[]; note?: string };

const CLAUDE = [
  ["anthropic-subscription/default", "bok-ultra"],
  ["anthropic-subscription/account-3", "ji.lee-max"],
] as const;
const CACHE_MS = 3 * 60_000;
const HERMES_MS = 4_000;

type Cache = { at: number; account: QuotaAccount };
let codexCache: Cache | null = null;

const hot = (used: number | null): "" | "mid" | "hot" =>
  used === null ? "" : used >= 90 ? "hot" : used >= 70 ? "mid" : "";

export function kstStamp(iso: string | null): string {
  if (iso === null) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t + 9 * 3_600_000).toISOString().slice(5, 16).replace("T", " ");
}

const bar = (w: QuotaWindow): string => {
  const used = w.used === null ? 0 : Math.max(0, Math.min(100, w.used));
  const pct = w.used === null ? "—" : `${Math.round(w.used)}%`;
  const when = kstStamp(w.resetsAt);
  const mark = hot(w.used);
  return `<p class="qwin"><span class="qbar"${mark ? ` data-hot="${mark}"` : ""} data-used="${w.used ?? ""}"><i style="width:${used}%"></i></span><span class="qmeta">${esc(w.label)} ${pct}${when ? ` · ${esc(when)}` : ""}</span></p>`;
};

export function quotaHtml(accounts: readonly QuotaAccount[]): string {
  const used = accounts.flatMap((a) => a.windows.map((w) => w.used).filter((n): n is number => n !== null));
  const worst = used.length === 0 ? null : Math.max(...used);
  const summary = worst === null ? "한도" : `한도 ${Math.round(worst)}%`;
  const rows = accounts
    .map(
      (a) =>
        `<section class="qrow"><b>${esc(a.name)}</b>${a.windows.map(bar).join("")}${a.note ? `<p class="qmeta">${esc(a.note)}</p>` : ""}</section>`,
    )
    .join("");
  return `<details class="quotas" open><summary>${esc(summary)}</summary>${rows}</details>`;
}

const readJson = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
};

const windowsOf = (raw: unknown): QuotaWindow[] => {
  if (typeof raw !== "object" || raw === null || !Array.isArray(Reflect.get(raw, "windows"))) return [];
  return (Reflect.get(raw, "windows") as unknown[]).flatMap((w) => {
    if (typeof w !== "object" || w === null) return [];
    const label = Reflect.get(w, "label");
    const used = Reflect.get(w, "usedPercent");
    const resets = Reflect.get(w, "resetsAt");
    if (typeof label !== "string") return [];
    return [
      {
        label,
        used: typeof used === "number" ? used : null,
        resetsAt: typeof resets === "string" ? resets : null,
      },
    ];
  });
};

const namesOf = (auth: unknown): Map<string, string> => {
  const out = new Map<string, string>();
  const accounts = Reflect.get(Reflect.get(auth ?? {}, "anthropic-subscription") ?? {}, "accounts");
  if (!Array.isArray(accounts)) return out;
  for (const a of accounts) {
    if (typeof a !== "object" || a === null) continue;
    const name = Reflect.get(a, "name");
    const display = Reflect.get(a, "displayName");
    if (typeof name === "string") out.set(name, typeof display === "string" && display !== "" ? display : name);
  }
  return out;
};

const claudeRows = (home: string): QuotaAccount[] => {
  const usage = readJson(join(home, ".omo/agent/subscription-usage.json"));
  const names = namesOf(readJson(join(home, ".omo/agent/auth.json")));
  const accounts = Reflect.get(usage ?? {}, "accounts");
  return CLAUDE.map(([key, fallback]) => {
    const id = key.slice("anthropic-subscription/".length);
    const raw = typeof accounts === "object" && accounts !== null ? Reflect.get(accounts, key) : undefined;
    return { id, name: names.get(id) ?? fallback, windows: windowsOf(raw) };
  });
};

const codexFrom = (raw: unknown): QuotaAccount => {
  const windows = Array.isArray(Reflect.get(raw ?? {}, "windows"))
    ? (Reflect.get(raw ?? {}, "windows") as unknown[]).flatMap((w) => {
        if (typeof w !== "object" || w === null) return [];
        const label = Reflect.get(w, "label");
        const used = Reflect.get(w, "used_percent");
        const resets = Reflect.get(w, "resets_at");
        if (typeof label !== "string") return [];
        return [
          {
            label,
            used: typeof used === "number" ? used : null,
            resetsAt: typeof resets === "string" ? resets : null,
          },
        ];
      })
    : [];
  const reason = Reflect.get(raw ?? {}, "unavailable_reason");
  const details = Reflect.get(raw ?? {}, "details");
  const note =
    typeof reason === "string" && reason !== ""
      ? reason
      : Array.isArray(details) && typeof details[0] === "string"
        ? details[0]
        : undefined;
  return { id: "codex", name: "Codex", windows, ...(note ? { note } : {}) };
};

const readCodex = async (now: number): Promise<QuotaAccount> => {
  if (codexCache !== null && now - codexCache.at < CACHE_MS) return codexCache.account;
  try {
    const proc = Bun.spawn(["hermes", "usage", "--provider", "openai-codex", "--json"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const timer = setTimeout(() => proc.kill(), HERMES_MS);
    const text = await new Response(proc.stdout).text();
    clearTimeout(timer);
    const code = await proc.exited;
    if (code !== 0) return { id: "codex", name: "Codex", windows: [], note: "조회 실패" };
    const account = codexFrom(JSON.parse(text));
    codexCache = { at: now, account };
    return account;
  } catch {
    return { id: "codex", name: "Codex", windows: [], note: "조회 실패" };
  }
};

export async function loadQuotas(now: number, home = homedir()): Promise<QuotaAccount[]> {
  const claude = claudeRows(home);
  const codex = await readCodex(now);
  const grok: QuotaAccount = {
    id: "grok",
    name: "Grok",
    windows: [],
    note: "사용량 API 없음",
  };
  return [...claude, codex, grok];
}

export const QUOTA_STYLE = `.quotas{margin:0 6px 10px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--panel);padding:6px 8px 8px}
.quotas summary{cursor:pointer;font-size:var(--fs-sm);font-weight:650;list-style:none;display:flex;justify-content:space-between}
.quotas summary::-webkit-details-marker{display:none}
.qrow{margin-top:8px}.qrow b{display:block;font-size:var(--fs-xs);font-weight:650}
.qwin{display:grid;grid-template-columns:72px 1fr;gap:6px;align-items:center;margin:3px 0}
.qbar{display:block;height:6px;border-radius:var(--r-pill);background:var(--on);overflow:hidden}
.qbar i{display:block;height:100%;background:var(--green)}
.qbar[data-hot="mid"] i{background:var(--needs)}.qbar[data-hot="hot"] i{background:var(--red)}
.qmeta{color:var(--muted);font-size:var(--fs-xs);line-height:1.3}`;
