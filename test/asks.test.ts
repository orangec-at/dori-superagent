import { expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { askCard } from "../src/board-thread-html.ts";
import { checkTarget, parseTarget } from "../src/ask-target.ts";
import { askAdd, askClose, asks, markSent, parseOptions, readAsk } from "../src/asks.ts";
import { main } from "../src/cli.ts";
import { Refusal } from "../src/refusal.ts";
import { setup } from "./harness-setup.ts";

const NOW = Date.UTC(2026, 10, 13, 1, 0, 0);

test("dori ask registers a decision, ask list shows it, ask close takes it off", async () => {
  const { d } = setup();
  const code = await main(
    [
      "ask",
      "vg-analytics",
      "--question",
      "vibeguard 분석 도구는?",
      "--option",
      "A=Umami Cloud 무료",
      "--option",
      "B=Plausible $9",
      "--recommend",
      "A",
      "--link",
      "https://github.com/o/r/issues/1",
    ],
    d,
  );
  expect(code).toBe(0);
  expect(readAsk(d.store.root, "vg-analytics")).toMatchObject({
    id: "vg-analytics",
    question: "vibeguard 분석 도구는?",
    options: [
      { key: "A", text: "Umami Cloud 무료" },
      { key: "B", text: "Plausible $9" },
    ],
    recommend: "A",
    link: "https://github.com/o/r/issues/1",
    status: "open",
  });
  expect(await main(["ask", "list"], d)).toBe(0);
  expect(await main(["ask", "close", "vg-analytics"], d)).toBe(0);
  expect(readAsk(d.store.root, "vg-analytics")?.status).toBe("closed");
  expect(asks(d.store.root).filter((a) => a.status === "open")).toEqual([]);
});

test("an ask is refused when its id, question, options, recommendation or link is bad", () => {
  const { d } = setup();
  const home = d.store.root;
  const options = parseOptions(["A=yes", "B=no"]);
  const add = (id: string, over: Partial<Parameters<typeof askAdd>[2]> = {}) =>
    askAdd(home, id, { question: "ship?", options, now: NOW, ...over });
  expect(() => add("Bad Id")).toThrow(Refusal);
  expect(() => add("close")).toThrow("subcommand");
  expect(() => add("ok-id", { question: " " })).toThrow("--question");
  expect(() => add("ok-id", { question: "x".repeat(501) })).toThrow("--question");
  expect(() => add("ok-id", { recommend: "C" })).toThrow("not one of the options");
  expect(() => add("ok-id", { link: "javascript:alert(1)" })).toThrow("--link");
  expect(() => parseOptions([])).toThrow("--option");
  expect(() => parseOptions(["yes"])).toThrow("KEY=text");
  expect(() => parseOptions(["a=lower"])).toThrow("KEY=text");
  expect(() => parseOptions(["A=x", "A=y"])).toThrow("unique");
  expect(() => parseOptions(["A="])).toThrow("characters");
  expect(asks(home)).toEqual([]);
});

test("markSent records the board's answer only for an open ask and one of its options; re-asking clears it", () => {
  const { d } = setup();
  const home = d.store.root;
  const options = parseOptions(["A=yes", "B=no"]);
  askAdd(home, "q-one", { question: "ship?", options, recommend: "A", now: NOW });
  expect(() => markSent(home, "q-one", "C", NOW)).toThrow("not an option");
  expect(() => markSent(home, "q-two", "A", NOW)).toThrow("no open ask");
  expect(markSent(home, "q-one", "B", NOW + 1).sent).toEqual({ choice: "B", at: NOW + 1 });
  askAdd(home, "q-one", { question: "ship now?", options, now: NOW + 2 });
  expect(readAsk(home, "q-one")?.sent).toBeUndefined();
  askClose(home, "q-one", NOW + 3);
  expect(() => markSent(home, "q-one", "A", NOW + 4)).toThrow("no open ask");
  expect(() => askClose(home, "q-none", NOW)).toThrow("no ask");
});

test("the chosen answer is kept: the board's choice, or ask close --answer, with the time it was chosen", () => {
  const { d } = setup();
  const home = d.store.root;
  const options = parseOptions(["A=yes", "B=no"]);
  askAdd(home, "q-board", { question: "ship?", options, recommend: "A", now: NOW });
  markSent(home, "q-board", "B", NOW + 1);
  expect(askClose(home, "q-board", NOW + 2)).toMatchObject({ status: "closed", answer: "B", answeredAt: NOW + 1 });
  askAdd(home, "q-slack", { question: "ship?", options, for: "bokyung", now: NOW });
  expect(askClose(home, "q-slack", NOW + 3, "A")).toMatchObject({
    answer: "A",
    answeredAt: NOW + 3,
    closedAt: NOW + 3,
  });
  askAdd(home, "q-late", { question: "ship?", options, now: NOW });
  askClose(home, "q-late", NOW + 4);
  expect(readAsk(home, "q-late")?.answer).toBeUndefined();
  expect(askClose(home, "q-late", NOW + 5, "다음 주에 다시")).toMatchObject({
    answer: "다음 주에 다시",
    closedAt: NOW + 4,
  });
  expect(() => askClose(home, "q-late", NOW, "a\nb")).toThrow("--answer");
  expect(() => askAdd(home, "q-x", { question: "q", options, blocks: "a\nb", now: NOW })).toThrow("--blocks");
});

test("dori ask --blocks keeps the blocked work; ask close --answer and ask stats count open ages and adoption", async () => {
  const { d, w } = setup();
  const out: string[] = [];
  const log = console.log;
  console.log = (...a: unknown[]) => void out.push(a.join(" "));
  const ask = (id: string, ...more: string[]) =>
    main(["ask", id, "--question", "q?", "--option", "A=a", "--option", "B=b", ...more], d);
  try {
    w.clock = NOW;
    await ask("q-old", "--recommend", "A", "--blocks", "coupas:0a1b2c3d 쇼츠 대본");
    await ask("q-mid", "--recommend", "A");
    await ask("q-new");
    await ask("q-done", "--recommend", "B");
    await ask("q-gone", "--recommend", "B");
    w.clock = NOW + 4 * 86_400_000;
    await ask("q-mid", "--recommend", "A");
    w.clock = NOW + 6 * 86_400_000;
    await ask("q-new");
    w.clock = NOW + 8 * 86_400_000;
    await main(["ask", "close", "q-done", "--answer", "B"], d);
    await main(["ask", "close", "q-gone"], d);
    expect(await main(["ask", "stats"], d)).toBe(0);
  } finally {
    console.log = log;
  }
  expect(readAsk(d.store.root, "q-old")?.blocks).toBe("coupas:0a1b2c3d 쇼츠 대본");
  expect(readAsk(d.store.root, "q-old")).not.toHaveProperty("target");
  expect(out.slice(-4)).toEqual([
    "ASK_CLOSED q-done answer=B",
    "ASK_CLOSED q-gone",
    "ASK_OPEN open=3 <1d=0 1-3d=1 3-7d=1 7d+=1 oldest=8.0d",
    "ASK_ADOPTION answered=1 recommended=1 adopted=1 rate=100% unrecorded=1",
  ]);
});

test("--target-file keeps the file's path and sha; ask check says unanswered, same, changed, missing or consumed, each with its own exit code", async () => {
  const { d, w } = setup();
  const home = d.store.root;
  const video = join(home, "hat-hook.mp4");
  writeFileSync(video, "v3");
  const out: string[] = [];
  const log = console.log;
  console.log = (...a: unknown[]) => void out.push(a.join(" "));
  const sha = (s: string) => new Bun.CryptoHasher("sha256").update(s).digest("hex").slice(0, 12);
  const big = "v4".repeat(1_300_000);
  const check = () => main(["ask", "check", "post-hat"], d);
  w.clock = NOW;
  try {
    const asked = await main(
      [
        "ask",
        "post-hat",
        "--question",
        "올릴까?",
        "--option",
        "A=올려",
        "--target",
        "모자걸이 v3",
        "--target-file",
        video,
      ],
      d,
    );
    expect(asked).toBe(0);
    expect(readAsk(home, "post-hat")?.target).toEqual({ label: "모자걸이 v3", path: video, sha256: sha("v3") });
    expect(await check()).toBe(5);
    markSent(home, "post-hat", "A", NOW + 1);
    expect(await check()).toBe(0);
    writeFileSync(video, big);
    expect(await check()).toBe(2);
    rmSync(video);
    expect(await check()).toBe(3);
    mkdirSync(video);
    expect(check()).rejects.toThrow("EISDIR");
    w.clock = NOW + 2;
    expect(await main(["ask", "close", "post-hat", "--consumed"], d)).toBe(0);
    expect(await check()).toBe(4);
  } finally {
    console.log = log;
  }
  expect(out).toEqual([
    `ASKED post-hat for=jaeil options=A target=${sha("v3")}`,
    "ASK_UNANSWERED",
    `TARGET_SAME ${sha("v3")} answer=A`,
    `TARGET_CHANGED ${sha("v3")} ${sha(big)}`,
    `TARGET_MISSING ${video}`,
    "ASK_CLOSED post-hat answer=A consumed",
    `TARGET_CONSUMED ${new Date(NOW + 2).toISOString()}`,
  ]);
});

test("a target is a label alone or a readable file; an ask without a file cannot be checked", () => {
  const { d } = setup();
  const home = d.store.root;
  const options = parseOptions(["A=merge"]);
  expect(parseTarget(undefined, undefined)).toBeUndefined();
  expect(parseTarget("o/r#12 head 1a2b3c4", undefined)).toEqual({ label: "o/r#12 head 1a2b3c4" });
  const f = join(home, "draft.md");
  writeFileSync(f, "x");
  expect(parseTarget(undefined, f)?.label).toBe(f);
  expect(() => parseTarget(undefined, join(home, "nope.md"))).toThrow("--target-file");
  expect(() => parseTarget("a\nb", undefined)).toThrow("--target");
  askAdd(home, "merge-12", { question: "병합?", options, target: { label: "o/r#12 head 1a2b3c4" }, now: NOW });
  expect(() => checkTarget(home, "merge-12")).toThrow("no --target-file");
  expect(() => checkTarget(home, "q-none")).toThrow("no ask");
  expect(() => askAdd(home, "check", { question: "q", options, now: NOW })).toThrow("subcommand");
});

test("the card shows the target label and the sha's first 8; ask close --consumed marks the approval used once", async () => {
  const { d, w } = setup();
  const home = d.store.root;
  const options = parseOptions(["A=올려"]);
  const target = { label: "모자걸이 v3", path: "/x/v3.mp4", sha256: "0123456789ab" };
  askAdd(home, "post-hat", { question: "올릴까?", options, target, now: NOW });
  expect(askCard(readAsk(home, "post-hat")!, NOW, null)).toContain(
    '<p class="target">대상: 모자걸이 v3 · <code>01234567</code></p>',
  );
  askAdd(home, "plain", { question: "q", options, now: NOW });
  expect(askCard(readAsk(home, "plain")!, NOW, null)).not.toContain('class="target"');
  w.clock = NOW + 1;
  expect(await main(["ask", "close", "plain"], d)).toBe(0);
  expect(readAsk(home, "plain")).not.toHaveProperty("consumedAt");
  w.clock = NOW + 2;
  expect(await main(["ask", "close", "post-hat", "--answer", "A", "--consumed"], d)).toBe(0);
  expect(readAsk(home, "post-hat")).toMatchObject({ status: "closed", answer: "A", consumedAt: NOW + 2 });
  expect(askClose(home, "post-hat", NOW + 3, undefined, true).consumedAt).toBe(NOW + 2);
  expect(askClose(home, "plain", NOW + 4, undefined, true)).toMatchObject({ closedAt: NOW + 1, consumedAt: NOW + 4 });
});
