import { expect, test } from "bun:test";
import type { Ask } from "../src/asks.ts";
import { type BotLive, LIVE_WORD, type LiveState } from "../src/board-live.ts";
import { officeTab } from "../src/board-office-html.ts";
import { NOW } from "./board-setup.ts";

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
  ask("dh-1", "drawhatha"),
  ask("dh-2", "sales"),
  ask("dev-1", "dori-superagent"),
  ask("misc-1", "personal"),
  ask("bk-1", "drawhatha", { for: "bokyung" }),
];
const room = (html: string, team: string): string =>
  html.slice(html.indexOf(`data-team="${team}"`), html.indexOf("</section>", html.indexOf(`data-team="${team}"`)));

test("by team, each ask of jaeil's sits on its project's floor, the unowned in 대표실, which counts them all once", () => {
  const html = officeTab(live, {}, true, { asks, now: NOW, token: "t" });
  const hq = html.slice(html.indexOf("data-hq"), html.indexOf('<div class="of">'));
  expect(hq).toContain("열린 안건 <span>4</span>");
  expect(hq).toContain('id="ask-misc-1"');
  expect(hq).not.toContain('id="ask-dh-1"');
  expect(room(html, "biz")).toContain("올라온 안건 2");
  expect(room(html, "biz")).toContain('id="ask-dh-2"');
  expect(room(html, "dev")).toContain('id="ask-dev-1"');
  expect(html).not.toContain("bk-1");
  expect(html.indexOf('data-team="dev"')).toBeLessThan(html.indexOf('data-team="biz"'));
  expect(html).toContain('<span class="fl">3F</span><b>개발팀</b>');
});

test("an ask whose floor team has no room stays in 대표실; by machine 대표실 holds them all, the rest counted", () => {
  const noBiz: LiveState = { ...live, teams: { teams: [live.teams!.teams[1]!], pairs: null, failed: null } };
  const byTeam = officeTab(noBiz, {}, true, { asks: [ask("dh-1", "drawhatha")], now: NOW, token: "t" });
  expect(byTeam.slice(byTeam.indexOf("data-hq"), byTeam.indexOf('<div class="of">'))).toContain('id="ask-dh-1"');
  const byMachine = officeTab(live, {}, false, { asks, now: NOW, token: "t" });
  expect(byMachine.match(/<article class="ask tidy"/g)).toHaveLength(2);
  expect(byMachine).toContain('<a class="amore" href="/?tab=asks">+2건 더');
  expect(byMachine).not.toContain("올라온 안건");
});

test("an agenda card names every option beside its buttons and posts to /decide; read only, the buttons are disabled", () => {
  const html = officeTab(live, {}, false, { asks: [ask("dh-1", "drawhatha")], now: NOW, token: null });
  expect(html).toContain("<b>A.</b> 진행");
  expect(html).toContain("<b>B.</b> 보류");
  expect(html).toContain('action="/decide"');
  expect(html).toContain("<fieldset disabled>");
  expect(html).toContain("읽기 전용이에요");
});
