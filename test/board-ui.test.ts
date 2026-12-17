import { expect, test } from "bun:test";
import { askAdd, parseOptions } from "../src/asks.ts";
import { LAYOUT_STYLE } from "../src/board-layout.ts";
import { listPane } from "../src/board-list-html.ts";
import type { Row } from "../src/board-status.ts";
import type { Tab } from "../src/board-list-html.ts";
import { quotaHtml } from "../src/board-quotas.ts";
import { tabBars } from "../src/board-tabs-html.ts";
import { emptyState } from "../src/board-thread-html.ts";
import { HOST, NOW, PHONE, start, tailnet } from "./board-setup.ts";

const DAY = 86_400_000;
const link = (t: Tab): string => `<a class="tab" data-t="${t}"></a>`;
const tabsOf = (html: string): string[] => [...html.matchAll(/data-t="(\w+)"/g)].map((m) => m[1] ?? "");
const page = async (url: string, q = "", headers = tailnet()): Promise<string> =>
  (await fetch(`${url}/${q}`, { headers })).text();

test("a phone's tab bar shows 작업, 확인 필요, 미션, 문서 and 더보기 with the rest; the full bar keeps every tab", () => {
  const [full, short] = tabBars("work", link).split('<nav class="tabs short"');
  expect(tabsOf(full ?? "")).toHaveLength(20);
  const [front, more] = (short ?? "").split('<details class="tmore">');
  expect(tabsOf(front ?? "")).toEqual(["work", "asks", "mission", "docs"]);
  expect(tabsOf(more ?? "")).toHaveLength(16);
  expect(more).toContain('<summary class="tab">더보기 ▾</summary>');
});

test("another open tab takes the fourth place of the phone's bar, and 문서 moves into 더보기", () => {
  const short = tabBars("ideas", link).split('<nav class="tabs short"')[1] ?? "";
  const [front, more] = short.split('<details class="tmore">');
  expect(tabsOf(front ?? "")).toEqual(["work", "asks", "mission", "ideas"]);
  expect(tabsOf(more ?? "")).toContain("docs");
  expect(tabsOf(more ?? "")).not.toContain("ideas");
});

test("the page is a nav column (header, tabs, limits) and the tab's body; the header names the tab, the time as HH:MM", async () => {
  const s = start();
  const html = await page(s.url);
  expect(html).toContain('<div class="app mk">');
  expect(html).toMatch(/<aside class="list" aria-label="작업 목록"><div class="lnav"><header class="lh">/);
  expect(html).toContain('<b><span class="brand">도리 보드 · </span>작업</b>');
  expect(html).toMatch(
    /<a class="meta" href="\/"><span class="d">11-13 <\/span>10:00<span class="z"> KST<\/span><\/a>/,
  );
  expect(html).toContain('</nav></div><div class="lbody">');
  expect(html).toContain('<input class="cv" id="cv" type="checkbox" aria-label="도리도라 대화">');
  expect(html).not.toContain('<span class="rob"');
  expect(await page(s.url, "", { host: HOST, "x-forwarded-for": PHONE })).toContain(
    '<span class="rob" title="허용된 계정·기기로 열어야 보낼 수 있어요.">읽기 전용</span>',
  );
});

test("the 일정 and 쿠파스 tabs sit in the three-column frame with their item on the right", async () => {
  const s = start();
  expect(await page(s.url, "?tab=timeline")).toContain('<div class="app mk pj">');
  expect(await page(s.url, "?tab=coupas")).toContain('<div class="app mk pj">');
});

test("7 KST days is still fresh, 8 is 묵은 것: the 확인 필요 list, its badge and the 전체 chip agree", async () => {
  const s = start();
  const options = parseOptions(["A=yes", "B=no"]);
  askAdd(s.home, "seven", { question: "7일?", options, now: NOW - 7 * DAY });
  askAdd(s.home, "eight", { question: "8일?", options, now: NOW - 8 * DAY });
  const asks = await page(s.url, "?tab=asks");
  const shown = asks.slice(0, asks.indexOf('<details class="astale">'));
  expect(shown).toContain('data-ask="seven"');
  expect(shown).not.toContain('data-ask="eight"');
  expect(asks).toContain('href="/?tab=asks">확인 필요 2</a>');
  const work = await page(s.url);
  expect(work).toContain("묵은 것 <span>1</span>");
  const all = Number(work.match(/>전체 (\d+)<\/a>/)?.[1]);
  const listed = [
    ...work.matchAll(/<(?:h3|details) class="sec">(?:<summary>)?<span[^>]*>(?!묵은)[^<]+<span>(\d+)<\/span>/g),
  ].reduce((n, m) => n + Number(m[1]), 0);
  expect(all).toBe(listed);
});

test("a tab whose right column is its open item has no conversation button", async () => {
  const s = start();
  for (const q of ["?tab=docs", "?tab=coupas", "?tab=timeline"])
    expect(await page(s.url, q)).not.toContain('class="cvb"');
  expect(await page(s.url)).toContain('<label class="cvb" for="cv">');
});

test("only jaeil's asks fold into 묵은 것; with nothing new, 내 차례 says so above the fold", async () => {
  const s = start();
  const options = parseOptions(["A=yes", "B=no"]);
  askAdd(s.home, "her-old", { question: "보경 님 오래된?", options, for: "bokyung", now: NOW - 10 * DAY });
  askAdd(s.home, "my-old", { question: "오래된?", options, now: NOW - 10 * DAY });
  const asks = await page(s.url, "?tab=asks");
  const hers = asks.slice(asks.indexOf('id="for-bokyung"'));
  expect(hers).toContain('data-ask="her-old"');
  expect(hers).not.toContain('class="astale"');
  expect(asks).toContain('href="/?tab=asks">확인 필요 2</a>');
  askAdd(s.home, "vg-analytics", { question: "분석 도구는?", options, now: NOW - 10 * DAY });
  const mine = await page(s.url, "?f=mine");
  expect(mine).toContain("새로 온 재일 님 차례는 없어요.");
  expect(mine).toContain("묵은 것 <span>2</span>");
});

test("the 연결 and 사무실 tabs keep their own frame", async () => {
  const s = start();
  expect(await page(s.url, "?tab=map")).toContain('<div class="app lk">');
  expect(await page(s.url, "?tab=office")).toContain('<div class="app ofm">');
});

test("the operator's turn older than a week folds into 묵은 것 unless it blocks work; the 확인 필요 badge counts the rest", async () => {
  const s = start();
  const options = parseOptions(["A=yes", "B=no"]);
  askAdd(s.home, "stale-q", { question: "오래된 질문?", options, recommend: "A", now: NOW - 10 * DAY });
  askAdd(s.home, "stale-block", { question: "막는 질문?", options, blocks: "vg:t1", now: NOW - 10 * DAY });
  const work = await page(s.url);
  expect(work).toContain('<details class="sec"><summary><span>묵은 것 <span>1</span> · 7일 넘음</span></summary>');
  expect(work).toContain('href="/?tab=asks">확인 필요 2</a>');
  const asks = await page(s.url, "?tab=asks");
  expect(asks).toContain('<details class="astale"><summary>묵은 것 1 · 7일 넘음</summary>');
  const shown = asks.slice(0, asks.indexOf('<details class="astale">'));
  expect(shown).toContain('data-ask="stale-block"');
  expect(shown).not.toContain('data-ask="stale-q"');
});

test("an old lane waiting on the operator stays in 재일 님 차례; only an old ask folds", () => {
  const row = (id: string, kind: Row["kind"], at: number): Row => ({
    id,
    kind,
    title: id,
    project: "p",
    word: "답 기다림",
    line: "",
    health: "stuck",
    section: "needs",
    at,
    prs: [],
  });
  const options = parseOptions(["A=yes", "B=no"]);
  const old = { id: "old-ask", question: "q?", options, createdAt: NOW - 10 * DAY } as unknown as Parameters<
    typeof listPane
  >[1]["checks"][number];
  const rows = [
    row("lead", "lead", NOW),
    row("lane:stuck", "lane", NOW - 20 * DAY),
    row("ask:old-ask", "ask", NOW - 10 * DAY),
  ];
  const s = { projects: [], checks: [old], missions: [], cards: {}, avatars: {}, agents: [] };
  const [, body] = listPane(rows, s, { tab: "work", f: "all", c: null, m: null, p: null, d: null }, NOW, null);
  const fold = body.slice(body.indexOf("묵은 것"));
  expect(body.slice(0, body.indexOf("묵은 것"))).toContain("lane:stuck");
  expect(fold).toContain("old-ask");
  expect(fold).not.toContain("lane:stuck");
});

test("an empty list is an icon, one line and what to do next", () => {
  expect(emptyState("📋", "열린 백로그가 없어요.", "한 줄씩 넣어요.")).toBe(
    '<div class="empty"><span class="ei" aria-hidden="true">📋</span><p>열린 백로그가 없어요.</p><p class="ea">한 줄씩 넣어요.</p></div>',
  );
  expect(emptyState("✅", "없어요.")).not.toContain('class="ea"');
});

test("the folded limits card says the fullest window on one line", () => {
  const html = quotaHtml(
    [
      { id: "a", name: "main", windows: [{ label: "5h", used: 40, resetsAt: null }] },
      { id: "b", name: "side", windows: [{ label: "7d", used: 92.4, resetsAt: null }] },
    ],
    false,
  );
  expect(html).toContain('<details class="quotas"><summary><span class="qk">한도</span><span class="qtop">');
  expect(html).toContain('<span class="qbar" data-hot="hot"><i style="width:92.4%"></i></span>side 7d <b>92%</b>');
});

test("the conversation is the right column from 1441px and a panel below it", () => {
  expect(LAYOUT_STYLE).toContain("@media (min-width:1441px){.app.mk{grid-template-columns:248px minmax(0,1fr) 420px}}");
  expect(LAYOUT_STYLE).toContain("@media (min-width:1024px) and (max-width:1440px){");
  expect(LAYOUT_STYLE).toContain(".app.mk:not(.pj) .cv:checked~.pane{transform:none;visibility:visible}");
});
