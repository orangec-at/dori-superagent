import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MUSE_QUIET_MS, musePresence } from "../src/board-presence.ts";
import { boardState } from "../src/board-state.ts";
import { boardVersions } from "../src/board-version.ts";
import { NOW, start, tailnet } from "./board-setup.ts";

const HOUR = 3_600_000;
const iso = (t: number): string => new Date(t).toISOString();
const jsonl = (rows: object[]): string => rows.map((r) => `${JSON.stringify(r)}\n`).join("");

/** Muse last came by at `visit` with 1 of its 3 messages read; endo is called, x-hunt leaves a file at `drop`. */
function seeded(visit: number, drop = NOW - HOUR) {
  const s = start();
  const { home } = s;
  mkdirSync(join(home, "muse"), { recursive: true });
  const visited = (at: number): void =>
    writeFileSync(
      join(home, "muse", "audit.jsonl"),
      jsonl([
        { at: iso(at), cmd: ["inbox", "--wait"], outcome: "read 0" },
        { at: iso(NOW), cmd: ["state"], outcome: "ok" },
      ]),
    );
  visited(visit);
  const sent = ["a", "b", "c"].map((text) => ({ at: "2026-11-13 09:00", text }));
  writeFileSync(join(home, "muse", "inbox.jsonl"), jsonl(sent));
  writeFileSync(join(home, "muse", "inbox.seen"), "1");
  const bot = { host: "", role: "bot" };
  const grok = { env: join(home, "x.env"), outbox: join(home, "grok", "outbox") };
  writeFileSync(
    join(home, "agents.json"),
    JSON.stringify([
      { ...bot, name: "endo", profile: "endo", description: "엔도(fedora): 검토" },
      { ...bot, name: "x-hunt", profile: "", description: "X Hunt", kind: "grokbot", grok },
    ]),
  );
  mkdirSync(join(home, "grok"));
  writeFileSync(join(home, "grok", "drop.log"), `${iso(drop)} OK x-hunt-am.md 10\n${iso(NOW)} OK d-1.md 10\n`);
  const rules = { muse: { scope: "ask", from: "BOARD.md 12줄" }, "x-hunt": { scope: "inside", quietHours: 26 } };
  writeFileSync(join(home, "bot-rules.json"), JSON.stringify(rules));
  const agent = (id: string) => boardState(s.store, NOW).agents.find((a) => a.id === id)!;
  return { ...s, agent, visited };
}

test("Muse's last visit and unread count come from its inbox; it stopped only past the quiet limit", () => {
  const { home, agent, visited } = seeded(NOW - MUSE_QUIET_MS);
  expect(musePresence(home, NOW)).toEqual({ at: NOW - MUSE_QUIET_MS, unread: 2, state: null });
  visited(NOW - MUSE_QUIET_MS - 1);
  expect(agent("muse")).toMatchObject({ state: "stopped", at: NOW - MUSE_QUIET_MS - 1 });
  writeFileSync(join(home, "muse", "BLOCKED"), "");
  expect(agent("muse").state).toBe("blocked");
  writeFileSync(join(home, "muse", "inbox.seen"), "?");
  expect(musePresence(home, NOW).unread).toBeNull();
});

test("a scheduled bot stops past its quietHours; without them silence is never a stop", () => {
  expect(seeded(NOW, NOW - 26 * HOUR).agent("bot:x-hunt")).toMatchObject({
    state: "waiting",
    line: "지시 기록 없음",
    at: NOW - 26 * HOUR,
  });
  const { home, agent } = seeded(NOW, NOW - 26 * HOUR - 1);
  expect(agent("bot:x-hunt").state).toBe("stopped");
  writeFileSync(join(home, "bot-rules.json"), JSON.stringify({ "x-hunt": { scope: "inside" } }));
  expect(agent("bot:x-hunt").state).toBe("waiting");
});

test("the 에이전트 tab shows an unread count only for who has an inbox, and 확인 안 됨 without a usable rule", async () => {
  const { url, home } = seeded(NOW - 3 * HOUR);
  const page = async (): Promise<string> => (await fetch(`${url}/?tab=agent`, { headers: tailnet() })).text();
  const row = (html: string, id: string): string => html.split(`data-agent="${id}"`)[1]!.split("</details>")[0]!;
  const html = await page();
  expect(html).toContain("멈춤 1 · Muse");
  expect(row(html, "muse")).toContain("안 읽은 글 2");
  expect(row(html, "muse")).toContain("허락: 밖으로 보내기는 재일 님 확인");
  expect(row(html, "muse")).toContain("마지막 접속 3시간 전");
  expect(row(html, "bot:endo")).not.toContain("안 읽은 글");
  expect(row(html, "bot:endo")).toContain("허락 범위 확인 안 됨");
  for (const bad of ["{", "null", '{"muse":{"scope":"all"}}']) {
    writeFileSync(join(home, "bot-rules.json"), bad);
    expect(row(await page(), "muse")).toContain("허락 범위 확인 안 됨");
  }
});

test("a Muse visit does not change the page's version, a stop does, and the page and its poll agree", () => {
  const { store, visited } = seeded(NOW - HOUR / 6);
  const gateway = () => ({ at: NOW - HOUR, platform: "slack", active: null, activePlatform: null });
  const versions = boardVersions(store, () => NOW, [], gateway);
  const before = versions.fresh();
  expect(versions.of(boardState(store, NOW, gateway))).toBe(before);
  visited(NOW);
  expect(versions.fresh()).toBe(before);
  visited(NOW - HOUR);
  expect(versions.fresh()).not.toBe(before);
});
