import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { esc } from "./board-thread-html.ts";

export type QuotaWindow = { label: string; used: number | null; resetsAt: string | null };
export type QuotaAccount = { id: string; name: string; windows: QuotaWindow[]; note?: string };

/** How long a Codex read is kept: a good one, and a failed one (so a broken hermes is not respawned on every page). */
const CODEX_MS = 3 * 60_000;
const CODEX_FAIL_MS = 60_000;
const HERMES_MS = 4_000;
const CLAUDE_KEY = "anthropic-subscription/";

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

export function quotaHtml(accounts: readonly QuotaAccount[], open = true): string {
  const top = accounts
    .flatMap((a) => a.windows.flatMap((w) => (w.used === null ? [] : [{ a, w, used: w.used }])))
    .sort((x, y) => y.used - x.used)[0];
  const summary = top
    ? `<span class="qk">한도</span><span class="qtop"><span class="qbar"${hot(top.used) ? ` data-hot="${hot(top.used)}"` : ""}><i style="width:${Math.min(100, top.used)}%"></i></span>${esc(top.a.name)} ${esc(top.w.label)} <b>${Math.round(top.used)}%</b></span><span class="qx">펼치기</span>`
    : `<span class="qk">한도</span>`;
  const rows = accounts
    .map(
      (a) =>
        `<section class="qrow"><b>${esc(a.name)}</b>${a.windows.map(bar).join("")}${a.note ? `<p class="qmeta">${esc(a.note)}</p>` : ""}</section>`,
    )
    .join("");
  return `<details class="quotas"${open ? " open" : ""}><summary>${summary}</summary>${rows}</details>`;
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

/** Every Claude subscription account the usage file lists, named as auth.json shows it (else its id). */
const claudeRows = (home: string): QuotaAccount[] => {
  const accounts = Reflect.get(readJson(join(home, ".omo/agent/subscription-usage.json")) ?? {}, "accounts");
  if (typeof accounts !== "object" || accounts === null) return [];
  const names = namesOf(readJson(join(home, ".omo/agent/auth.json")));
  return Object.keys(accounts)
    .filter((key) => key.startsWith(CLAUDE_KEY))
    .sort()
    .map((key) => {
      const id = key.slice(CLAUDE_KEY.length);
      return { id, name: names.get(id) ?? id, windows: windowsOf(Reflect.get(accounts, key)) };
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

/** `hermes usage` for Codex as parsed JSON; throws on a non-zero exit, bad JSON, or after HERMES_MS. */
export async function hermesCodex(): Promise<unknown> {
  const proc = Bun.spawn(["hermes", "usage", "--provider", "openai-codex", "--json"], {
    stdout: "pipe",
    stderr: "ignore",
  });
  const timer = setTimeout(() => proc.kill(), HERMES_MS);
  try {
    const text = await new Response(proc.stdout).text();
    if ((await proc.exited) !== 0) throw new Error("hermes usage failed");
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

const GROK: QuotaAccount = { id: "grok", name: "Grok", windows: [], note: "사용량 API 없음" };

/** `read` never waits: Claude from its files, Codex from the last read; `ready` settles when a started Codex read has. */
export type QuotaReader = { read: (now: number) => QuotaAccount[]; ready: () => Promise<void> };

/**
 * The limits a page shows. Reading Codex spawns hermes, so a page only starts it (once at a time) when the kept read is
 * past CODEX_MS (CODEX_FAIL_MS after a failure) and draws what is kept meanwhile.
 */
export function quotaReader(home = homedir(), codex: () => Promise<unknown> = hermesCodex): QuotaReader {
  let kept: QuotaAccount = { id: "codex", name: "Codex", windows: [], note: "불러오는 중" };
  let until = 0;
  let pending: Promise<void> | null = null;
  const refresh = (now: number): Promise<void> =>
    codex().then(
      (raw) => {
        kept = codexFrom(raw);
        until = now + CODEX_MS;
      },
      () => {
        kept = { id: "codex", name: "Codex", windows: [], note: "조회 실패" };
        until = now + CODEX_FAIL_MS;
      },
    );
  return {
    read: (now) => {
      if (now >= until && pending === null) pending = refresh(now).finally(() => (pending = null));
      return [...claudeRows(home), kept, GROK];
    },
    ready: () => pending ?? Promise.resolve(),
  };
}

export const QUOTA_STYLE = `.quotas{margin:0 6px 10px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--panel);padding:6px 8px 8px}
.quotas summary{cursor:pointer;font-size:var(--fs-sm);font-weight:650;list-style:none;display:flex;justify-content:space-between}
.quotas summary::-webkit-details-marker{display:none}.quotas summary{align-items:center;gap:8px;min-height:32px}.qtop{flex:1;min-width:0;display:flex;align-items:center;gap:6px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.qtop .qbar{flex:none;width:44px}.qx{flex:none;color:var(--link);font-weight:500}.quotas[open] .qtop{display:none}.quotas[open] .qx::after{content:" ▴"}.quotas:not([open]) .qx::after{content:" ▾"}
@media (max-width:767px){.quotas{margin:0 4px 8px;padding:4px 10px}.quotas summary{min-height:var(--tap)}}
.qrow{margin-top:8px}.qrow b{display:block;font-size:var(--fs-xs);font-weight:650}
.qwin{display:grid;grid-template-columns:72px 1fr;gap:6px;align-items:center;margin:3px 0}
.qbar{display:block;height:6px;border-radius:var(--r-pill);background:var(--on);overflow:hidden}
.qbar i{display:block;height:100%;background:var(--green)}
.qbar[data-hot="mid"] i{background:var(--needs)}.qbar[data-hot="hot"] i{background:var(--red)}
.qmeta{color:var(--muted);font-size:var(--fs-xs);line-height:1.3}`;
