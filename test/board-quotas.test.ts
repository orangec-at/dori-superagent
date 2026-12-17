import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { kstStamp, quotaHtml, type QuotaAccount, quotaReader } from "../src/board-quotas.ts";
import { HOST, PHONE, start, tailnet } from "./board-setup.ts";

const rows: QuotaAccount[] = [
  {
    id: "default",
    name: "bok-ultra",
    windows: [{ label: "7d", used: 69, resetsAt: "2026-12-19T10:00:00.000Z" }],
  },
  { id: "grok", name: "Grok", windows: [], note: "사용량 API 없음" },
];

const homes: string[] = [];
afterEach(() => {
  for (const h of homes.splice(0)) rmSync(h, { recursive: true, force: true });
});

/** A home with the omo usage and auth files: two Claude accounts (one named in auth.json) and an unrelated provider. */
function home(): string {
  const h = mkdtempSync(join(tmpdir(), "dori-quotas-"));
  homes.push(h);
  mkdirSync(join(h, ".omo/agent"), { recursive: true });
  const win = (label: string, usedPercent: number | null) => ({
    label,
    usedPercent,
    resetsAt: "2026-12-19T10:00:00.000Z",
  });
  writeFileSync(
    join(h, ".omo/agent/subscription-usage.json"),
    JSON.stringify({
      accounts: {
        "anthropic-subscription/default": { windows: [win("5h", 69), win("7d", 70)] },
        "anthropic-subscription/account-3": { windows: [win("7d", 90), { label: 5 }, win("1d", null)] },
        "openai/other": { windows: [win("5h", 10)] },
      },
    }),
  );
  writeFileSync(
    join(h, ".omo/agent/auth.json"),
    JSON.stringify({ "anthropic-subscription": { accounts: [{ name: "default", displayName: "main-ultra" }] } }),
  );
  return h;
}

const codexJson = { windows: [{ label: "Session", used_percent: 40, resets_at: "2026-12-17T03:27:00Z" }] };

test("quota panel carries the used percent, the KST reset, and a details toggle open unless folded", () => {
  const html = quotaHtml(rows);
  expect(html).toContain('<details class="quotas" open>');
  expect(html).toContain('data-used="69"');
  expect(html).toContain(kstStamp("2026-12-19T10:00:00.000Z"));
  expect(kstStamp("2026-12-19T10:00:00.000Z")).toBe("12-19 19:00");
  expect(quotaHtml(rows, false)).toContain('<details class="quotas">');
});

test("the reader lists every Claude account of the usage file, named from auth.json, with 70 and 90 marked", async () => {
  const r = quotaReader(home(), async () => codexJson);
  const [a3, main] = r.read(0);
  expect(a3).toEqual({
    id: "account-3",
    name: "account-3",
    windows: [
      { label: "7d", used: 90, resetsAt: "2026-12-19T10:00:00.000Z" },
      { label: "1d", used: null, resetsAt: "2026-12-19T10:00:00.000Z" },
    ],
  });
  expect(main?.name).toBe("main-ultra");
  expect(main?.windows.map((w) => w.used)).toEqual([69, 70]);
  const html = quotaHtml(r.read(0));
  expect(html).toContain('data-hot="hot" data-used="90"');
  expect(html).toContain('data-hot="mid" data-used="70"');
  expect(html).toContain('<span class="qbar" data-used="69">');
});

test("Codex is read in the background: the first page shows 불러오는 중, the next the kept read until it is stale", async () => {
  let runs = 0;
  const r = quotaReader(home(), async () => {
    runs++;
    return codexJson;
  });
  expect(r.read(0).find((a) => a.id === "codex")?.note).toBe("불러오는 중");
  r.read(1);
  await r.ready();
  expect(runs).toBe(1);
  const codex = r.read(2).find((a) => a.id === "codex");
  expect(codex?.windows).toEqual([{ label: "Session", used: 40, resetsAt: "2026-12-17T03:27:00Z" }]);
  r.read(3 * 60_000 - 1);
  expect(runs).toBe(1);
  r.read(3 * 60_000);
  await r.ready();
  expect(runs).toBe(2);
});

test("a failed Codex read shows 조회 실패 and is not retried for a minute", async () => {
  let runs = 0;
  const r = quotaReader(home(), async () => {
    runs++;
    throw new Error("hermes down");
  });
  r.read(0);
  await r.ready();
  expect(r.read(1).find((a) => a.id === "codex")?.note).toBe("조회 실패");
  r.read(59_999);
  expect(runs).toBe(1);
  r.read(60_000);
  await r.ready();
  expect(runs).toBe(2);
});

test("a home without the usage file still shows Codex and Grok", () => {
  const empty = mkdtempSync(join(tmpdir(), "dori-quotas-"));
  homes.push(empty);
  expect(
    quotaReader(empty, async () => codexJson)
      .read(0)
      .map((a) => a.id),
  ).toEqual(["codex", "grok"]);
});

test("the board shows the card to a writer only, folded when the operator's cookie says so", async () => {
  const s = start({ quotas: quotaReader(home(), async () => codexJson) });
  const page = async (headers: Record<string, string>) => (await fetch(`${s.url}/`, { headers })).text();
  expect(await page(tailnet())).toContain('<details class="quotas" open>');
  expect(await page(tailnet({ cookie: "theme=x; board-quotas=0" }))).toContain('<details class="quotas">');
  expect(await page({ host: HOST, "x-forwarded-for": PHONE })).not.toContain('class="quotas"');
});

test("a board without a reader has no card", async () => {
  const s = start();
  expect(await (await fetch(`${s.url}/`, { headers: tailnet() })).text()).not.toContain('class="quotas"');
});
