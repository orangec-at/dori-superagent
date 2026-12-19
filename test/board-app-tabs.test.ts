import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ledgerAdd } from "../src/ledger.ts";
import { NO_HISTORY } from "../src/vault-git.ts";
import { vaultSource } from "../src/vault-index.ts";
import { BOT_MACHINE, start, tailnet } from "./board-setup.ts";

const AT = Date.UTC(2026, 10, 13, 0, 0, 0);

function withFiles() {
  const board = start();
  ledgerAdd(board.home, new Date(AT).toISOString(), { said: "장부 한 줄", to: "lane x", lane: "x" });
  mkdirSync(join(board.home, "state"), { recursive: true });
  writeFileSync(
    join(board.home, "state", "machines.json"),
    JSON.stringify({
      at: AT,
      machines: [
        {
          name: "fedora",
          kind: "ssh",
          battery: false,
          up: true,
          checkedAt: AT,
          seenAt: AT,
          misses: 0,
          why: "ssh: secret detail",
          reading: { uptimeS: 7200, load: [1, 1, 1], cpus: 4, memPct: 50, diskPct: 95, power: null },
          spec: null,
          specNote: null,
        },
      ],
    }),
  );
  mkdirSync(join(board.home, "timelines"), { recursive: true });
  writeFileSync(
    join(board.home, "timelines", "a.json"),
    JSON.stringify({
      project: "a",
      title: "A 일정",
      updatedAt: "2026-11-13",
      stages: ["기획", "개발"],
      items: [{ id: "i1", name: "기능", stage: "개발", state: "진행", next: "다음", owner: "도리", target: "" }],
    }),
  );
  return board;
}

const read = async (url: string, path: string) =>
  (await (await fetch(`${url}${path}`, { headers: tailnet() })).json()) as Record<string, unknown>;

test("the 장부, 머신 and 일정 reads answer only a writer, never cached", async () => {
  const { url } = withFiles();
  for (const path of ["/api/v1/ledger", "/api/v1/machines", "/api/v1/timeline"]) {
    expect((await fetch(`${url}${path}`)).status).toBe(403);
    expect((await fetch(`${url}${path}`, { headers: tailnet({ "tailscale-user-login": "" }) })).status).toBe(403);
    const ok = await fetch(`${url}${path}`, { headers: tailnet() });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
  }
});

test("a ledger line carries the fields its row and detail show", async () => {
  const { url } = withFiles();
  const res = await read(url, "/api/v1/ledger");
  const [e] = res["entries"] as Record<string, unknown>[];
  expect(Object.keys(e!).sort()).toEqual([
    "at",
    "id",
    "lane",
    "links",
    "path",
    "result",
    "rev",
    "said",
    "status",
    "to",
  ]);
  expect(e!["said"]).toBe("장부 한 줄");
  expect((res["statuses"] as string[][]).map(([s]) => s)).toEqual(["new", "working", "waiting", "done", "dropped"]);
});

test("a computer is the words its card shows, never the collection's error detail", async () => {
  const { url } = withFiles();
  const res = await read(url, "/api/v1/machines");
  const [m] = res["machines"] as Record<string, unknown>[];
  expect(Object.keys(m!).sort()).toEqual(["bars", "hw", "meta", "name", "power", "seen", "up"]);
  expect(m!["seen"]).toBe("켜짐");
  expect(m!["bars"]).toEqual([
    { label: "load", v: 25, tone: "", text: "1.00 / 1.00 / 1.00" },
    { label: "메모리", v: 50, tone: "", text: "50%" },
    { label: "디스크", v: 95, tone: "bad", text: "95%" },
  ]);
  expect(JSON.stringify(res)).not.toContain("secret");
});

const ACTOR = { computer: "fedora", cli: "claude", source: "x", provider: null, model: null, via: null, from: [] };

test("the 연결 read answers only a writer, with the old tab's own list and map", async () => {
  const board = start();
  writeFileSync(
    join(board.home, "board-links.json"),
    JSON.stringify({
      generatedAt: AT,
      unknown: [],
      actors: [
        {
          ...ACTOR,
          id: "lead",
          label: "도리도라",
          kind: "lead",
          channels: [{ name: "Slack", with: "재일 님", dir: "both" }],
        },
        { ...ACTOR, id: "lane:a", label: "a", kind: "lane", from: ["lead"], channels: [] },
      ],
    }),
  );
  expect(
    (await fetch(`${board.url}/api/v1/map`, { headers: tailnet({ "x-forwarded-for": BOT_MACHINE }) })).status,
  ).toBe(403);
  const res = await read(board.url, "/api/v1/map");
  expect(Object.keys(res).sort()).toEqual(["list", "pane"]);
  const old = await (await fetch(`${board.url}/?tab=map`, { headers: tailnet() })).text();
  expect(res["pane"]).toContain('aria-label="연결 지도"');
  for (const k of ["list", "pane"]) expect(old).toContain(res[k] as string);
});

test("the 옵시디언 read answers a reader on any device, never a stranger, and draws what the old tab draws", async () => {
  const root = mkdtempSync(join(tmpdir(), "dori-vault-"));
  mkdirSync(join(root, "life"));
  writeFileSync(join(root, "Home.md"), "# 홈\n[[Life Note]]");
  writeFileSync(join(root, "life", "Life Note.md"), "[[Home]]");
  const vault = vaultSource(root, async () => NO_HISTORY);
  await vault.refresh();
  const { url } = start({ vault });
  for (const headers of [
    {},
    tailnet({ "tailscale-user-login": "someone@example.com" }),
    tailnet({ host: "127.0.0.1:8446" }),
  ])
    expect((await fetch(`${url}/api/v1/vault`, { headers })).status).toBe(403);
  const other = tailnet({ "x-forwarded-for": BOT_MACHINE });
  const q = "?q=Life&n=life%2FLife+Note.md";
  const res = (await (await fetch(`${url}/api/v1/vault${q}`, { headers: other })).json()) as Record<string, string>;
  expect(res["kind"]).toBe("ready");
  expect(res["pane"]).toContain("life/Life Note.md");
  const old = await (await fetch(`${url}/?tab=vault&${q.slice(1)}`, { headers: other })).text();
  for (const k of ["list", "pane"]) expect(old).toContain(res[k]!);
  rmSync(root, { recursive: true, force: true });
});

test("a timeline carries its stages, owners and items", async () => {
  const { url } = withFiles();
  const [t] = (await read(url, "/api/v1/timeline"))["timelines"] as Record<string, unknown>[];
  expect(t!["owners"]).toEqual([["도리", 1]]);
  expect(t!["stages"]).toEqual(["기획", "개발"]);
  expect((t!["items"] as { stage: string }[])[0]!.stage).toBe("개발");
});
