import { expect, test } from "bun:test";
import { askAdd, asks, parseOptions } from "../src/asks.ts";
import { byPerson } from "../src/board-asks.ts";
import { ageLabel, decideOrder } from "../src/board-asks-html.ts";
import { NOW, start, tailnet } from "./board-setup.ts";

const options = parseOptions(["A=yes", "B=no"]);
const DAY = 86_400_000;
const list = async (url: string, q: string): Promise<string> =>
  ((await (await fetch(`${url}/${q}`, { headers: tailnet() })).text()).split('aria-label="작업 목록"')[1] ?? "").split(
    "</aside>",
  )[0] ?? "";
const rowIds = (html = "") => [...html.matchAll(/<details class="arow" data-ask="([\w-]+)"/g)].map((m) => m[1]);

function fixture() {
  const b = start();
  const add = (id: string, before: number, more: Record<string, unknown> = {}) =>
    askAdd(b.home, id, { question: `${id}? 자세한 설명.`, options, project: "dori", now: NOW - before, ...more });
  add("old-15", 15 * DAY, { recommend: "B", project: "vg" });
  add("old-3", 3 * DAY);
  add("blk", 12 * DAY, { blocks: "vg:t1", recommend: "A", project: "vg" });
  add("new-a", 60_000, { recommend: "A" });
  add("new-b", 0);
  add("bk-1", 0, { for: "bokyung", recommend: "A" });
  return b;
}

test("확인 필요 numbers each person's asks in the order to decide: blocking, today's newest first, then oldest first", async () => {
  const { url, home } = fixture();
  const jaeil = byPerson(asks(home))[0]!.asks;
  expect(decideOrder(jaeil, NOW).map((a) => a.id)).toEqual([
    "blk",
    "new-b",
    "new-a",
    "vg-analytics",
    "old-15",
    "old-3",
  ]);
  expect(jaeil.map((a) => ageLabel(a, NOW))).toContain("15일");
  const [mine] = (await list(url, "?tab=asks")).split('id="for-bokyung"');
  expect(mine).toContain('<p class="guide">위에서부터 정하면 돼요</p>');
  // A blocking ask stays on top however old; the others past a week fold into 묵은 것, numbered on after the rest.
  expect(rowIds(mine)).toEqual(["blk", "new-b", "new-a", "vg-analytics", "old-3", "old-15"]);
  expect(mine).toContain('<details class="astale"><summary>묵은 것 1 · 7일 넘음</summary>');
  expect(mine).toContain(
    '<summary><b class="an">1</b><span class="aa">vg</span><span class="aq">blk?</span><span class="ar">A. yes</span><span class="ag">12일</span></summary>',
  );
  expect(mine).toContain('<span class="ar">—</span><span class="ag">오늘</span>');
  expect(mine?.match(/<details class="arow"[^>]*>.*?<article class="ask tidy"/g)).toHaveLength(6);
});

test("전체 추천대로 lists the shown asks of jaeil's with a recommendation and counts the skipped; bokyung's have none", async () => {
  const { url } = fixture();
  const [mine, hers] = (await list(url, "?tab=asks")).split('id="for-bokyung"');
  // Only the asks on show: old-15 sits folded in 묵은 것, so its recommendation is not sent.
  expect(mine).toContain('data-bulk="bulk-dlg">전체 추천대로 3</button>');
  expect(mine).toContain("추천대로 3개 답할까요? (영역: 전체)");
  expect(mine?.split('<dialog id="bulk-dlg"')[1]?.split("</dialog>")[0]?.match(/<li>/g)).toHaveLength(3);
  expect(mine).toContain("<li>blk? → <b>A. yes</b></li>");
  expect(mine).toContain("추천이 없는 2개는 건너뛰어요.");
  expect(hers).not.toContain("data-bulk");
  expect(hers).toContain('data-ask="bk-1" data-rec="A"');
  const vg = await list(url, "?tab=asks&proj=vg");
  expect(rowIds(vg)).toEqual(["blk", "old-15"]);
  expect(vg).toContain("추천대로 1개 답할까요? (영역: vg)");
  expect(vg).not.toContain("건너뛰어요");
  expect(vg).toContain('<a class="tab on" href="/?tab=asks&amp;proj=vg" data-area="vg">vg 1</a>');
});
