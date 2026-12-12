import { expect, test } from "bun:test";
import { type Ask, askAdd, readAsk } from "../src/asks.ts";
import { type BotLive, LIVE_WORD, type LiveState } from "../src/board-live.ts";
import { askAside } from "../src/board-office-hq.ts";
import { officeTab } from "../src/board-office-html.ts";
import { HOST, NOW, start, tailnet } from "./board-setup.ts";

const bot = (name: string): BotLive => ({
  name,
  label: name,
  machine: "fedora",
  task: null,
  status: "idle",
  word: LIVE_WORD.idle,
  at: NOW,
  running: 0,
});
const live: LiveState = {
  generatedAt: NOW,
  bots: [bot("gibungi"), bot("endo")],
  teams: {
    teams: [
      { id: "biz", name: "사업팀", members: ["gibungi"], note: "" },
      { id: "dev", name: "개발팀", members: ["endo"], note: "" },
    ],
    pairs: null,
    failed: null,
  },
};
const ask = (id: string, project: string, o: Partial<Ask> = {}): Ask => ({
  id,
  question: `${id} 할까요?`,
  options: [
    { key: "A", text: "진행" },
    { key: "B", text: "보류" },
  ],
  recommend: "A",
  project,
  status: "open",
  createdAt: NOW - 60_000,
  ...o,
});
const asks = [
  ask("dh-1", "drawhatha", { openedAt: NOW - 1_000 }),
  ask("dh-2", "sales", { sent: { choice: "A", at: NOW - 2_000 }, openedAt: NOW - 3_000 }),
  ask("dev-1", "dori-superagent"),
  ask("misc-1", "personal"),
  ask("bk-1", "drawhatha", { for: "bokyung" }),
];
const lane = (html: string, stage: string): string =>
  html.slice(html.indexOf(`data-stage="${stage}"`), html.indexOf("</section>", html.indexOf(`data-stage="${stage}"`)));

test("도리 컴퍼니's title tops the pane; jaeil's asks sit in 새로 옴, 보는 중 once opened, 답함 once answered", () => {
  const html = officeTab(live, {}, true, { asks, now: NOW, token: "t", pick: "dev-1", by: null });
  expect(html).toStartWith(
    '<h2 class="co" id="hq" data-hq>🏢 도리 컴퍼니 · 대표실 <span>열린 안건 <b>4</b></span></h2>',
  );
  expect(lane(html, "new")).toContain('data-ask="dev-1"');
  expect(lane(html, "new")).toContain('data-ask="misc-1"');
  expect(lane(html, "new")).toContain('<a class="kc on" href="/?tab=office&amp;d=dev-1"');
  expect(lane(html, "seen")).toContain('data-ask="dh-1"');
  expect(lane(html, "sent")).toContain('data-ask="dh-2"');
  expect(lane(html, "sent")).toContain("답 A");
  expect(html).not.toContain("bk-1");
  expect(html).toContain('<span class="fl">1F</span><b>사업팀</b><span>1명 · 안건 2</span>');
  expect(html.indexOf('data-team="dev"')).toBeLessThan(html.indexOf('data-team="biz"'));
});

test("an open ask's aside is the 확인 필요 card posting to /decide; read only it is disabled; a gone ask says so", () => {
  const html = askAside(asks, "dh-1", NOW, null);
  expect(html).toContain("<b>A.</b> 진행");
  expect(html).toContain('action="/decide"');
  expect(html).toContain("<fieldset disabled>");
  expect(askAside(asks, "bk-1", NOW, "t")).toContain("이 안건은 닫혔거나 없어요.");
});

test("opening an ask's detail on the 사무실 tab marks it 보는 중 for a writer only, once", async () => {
  const s = start();
  askAdd(s.home, "jl-pick", { question: "고를까?", options: ask("x", "").options, now: NOW - 10 });
  await fetch(`${s.url}/?tab=office&d=jl-pick`, { headers: { host: HOST } });
  expect(readAsk(s.home, "jl-pick")?.openedAt).toBeUndefined();
  const page = await (await fetch(`${s.url}/?tab=office&d=jl-pick`, { headers: tailnet() })).text();
  const first = readAsk(s.home, "jl-pick")?.openedAt;
  expect(first).toBeNumber();
  expect(page).toContain('aria-label="안건 자세히"');
  expect(page).toContain('<input class="dt" id="dt" type="checkbox" checked');
  await fetch(`${s.url}/?tab=office&d=jl-pick`, { headers: tailnet() });
  expect(readAsk(s.home, "jl-pick")?.openedAt).toBe(first);
});
