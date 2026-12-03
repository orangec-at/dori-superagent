import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { askAdd, askClose, markSent, parseOptions } from "../src/asks.ts";
import { autopilotTick, IDLE_CHECK_MS } from "../src/autopilot.ts";
import { readAssignments, recordAssignment } from "../src/autopilot-store.ts";
import { firstLines, heldKeys } from "../src/autopilot-waits.ts";
import { loadRoadmaps, taskId } from "../src/roadmap.ts";
import { HOUR, NOON_KST, setup } from "./autopilot-setup.ts";
import { AUTOPILOT_ENV, pinEnv } from "./env-pin.ts";

pinEnv(AUTOPILOT_ENV);

const ROADMAP = "# 쿠파스\n- 담당: hongbungi\n\n## 다음 할 일\n- [ ] 쇼츠 대본 초안\n- [ ] 반응 기록 표 정리\n";
const SHORTS = taskId("coupas", "쇼츠 대본 초안");
const iso = (ms: number) => new Date(ms).toISOString();

function world(roadmap = ROADMAP, bots = ["hongbungi"]) {
  const s = setup({ coupas: roadmap }, HOUR, bots);
  const ran = (at: number, text: string, outcome: string, extra: Record<string, unknown> = {}, agent = "hongbungi") => {
    const start = { at: iso(at), agent, text: text.slice(0, 200), until: iso(at + 1_800_000) };
    writeFileSync(join(s.home, "delegate-runs.jsonl"), `${JSON.stringify(start)}\n`, { flag: "a" });
    const end = { ...start, outcome, output: "", endedAt: iso(at + 1000), ...extra };
    writeFileSync(join(s.home, "delegations.jsonl"), `${JSON.stringify(end)}\n`, { flag: "a" });
  };
  const tick = () => autopilotTick(s.d, s.launch);
  return { ...s, ran, tick, options: parseOptions(["A=밝게", "B=차분하게"]) };
}

describe("autopilot: a bot waiting on a person's answer gets other work, and the blocked line first once answered", () => {
  test("waiting is idle, not busy; the answered line goes first, with the answer, once the bot is idle again", async () => {
    const { home, w, launched, ran, tick, options } = world();
    await tick();
    expect(launched[0]!.text).toContain("쇼츠 대본 초안");
    ran(NOON_KST + 1000, launched[0]!.text, "ok");
    askAdd(home, "q-shorts", {
      question: "톤은?",
      options,
      recommend: "A",
      blocks: `coupas:${SHORTS} 쇼츠 대본`,
      now: w.clock,
    });

    w.clock = NOON_KST + 2 * HOUR + 10 * 60_000;
    expect(await tick()).toContain("[AUTOPILOT] 유휴 봇 배정: hongbungi 유휴(2시간) -> coupas: 반응 기록 표 정리");
    markSent(home, "q-shorts", "A", w.clock + 1000);
    ran(w.clock + 2000, launched[1]!.text, "ok");

    w.clock += IDLE_CHECK_MS;
    await tick();
    expect(launched).toHaveLength(2);
    w.clock += 2 * HOUR;
    expect(await tick()).toContain("[AUTOPILOT] 유휴 봇 배정: hongbungi 답 받음 -> coupas: 쇼츠 대본 초안");
    expect(launched[2]!.text.startsWith(`[autopilot coupas ${SHORTS}]`)).toBe(true);
    expect(launched[2]!.text).toContain("질문 q-shorts의 답: A (밝게)");
    expect(readAssignments(home).at(-1)).toMatchObject({ task: SHORTS, reason: "answered", bot: "hongbungi" });

    ran(w.clock + 1000, launched[2]!.text, "ok");
    w.clock += 3 * HOUR;
    await tick();
    expect(launched).toHaveLength(3);
  });

  test("a line an open ask blocks is never handed out; closing the ask frees it, a later answer does not again", async () => {
    const { home, w, launched, ran, tick, options } = world();
    askAdd(home, "q-shorts", { question: "톤은?", options, blocks: `coupas:${SHORTS}`, now: w.clock });
    askAdd(home, "q-free", { question: "아무거나", options, blocks: "그냥 메모", now: w.clock });
    await tick();
    expect(launched.map((l) => l.text.includes("반응 기록 표 정리"))).toEqual([true]);
    askClose(home, "q-shorts", w.clock + 1000);
    w.clock += 3 * HOUR;
    await tick();
    expect(launched[1]!.text).toContain("질문 q-shorts가 닫혔다");

    ran(w.clock + 1000, launched[1]!.text, "ok");
    askClose(home, "q-shorts", w.clock + 2000, "A");
    w.clock += 3 * HOUR;
    await tick();
    expect(launched.filter((l) => l.text.includes("쇼츠 대본 초안"))).toHaveLength(1);
  });

  test("an answered line waits for the bot that had it: another owner idle first, or a stall, does not take it", async () => {
    const both = `# 쿠파스\n- 담당: hongbungi, bido\n\n## 다음 할 일\n- [ ] 쇼츠 대본 초안\n- [ ] 반응 기록 표 정리\n- [ ] 주간 요약 초안\n`;
    const { home, w, launched, ran, tick, options } = world(both, ["hongbungi", "bido"]);
    await tick();
    expect(launched.map((l) => [l.bot, l.text.includes("쇼츠 대본 초안")])).toEqual([
      ["hongbungi", true],
      ["bido", false],
    ]);
    ran(NOON_KST + 1000, launched[0]!.text, "ok");
    ran(NOON_KST + 1000, launched[1]!.text, "ok", {}, "bido");
    askAdd(home, "q-shorts", { question: "톤은?", options, blocks: `coupas:${SHORTS}`, now: NOON_KST + 2000 });
    markSent(home, "q-shorts", "B", NOON_KST + HOUR);
    ran(NOON_KST + HOUR, "상태 확인", "ok");
    expect(
      heldKeys(home, loadRoadmaps(home), readAssignments(home), NOON_KST + HOUR, ["hongbungi", "bido"]).has(
        `coupas:${SHORTS}`,
      ),
    ).toBe(true);

    w.clock = NOON_KST + 2 * HOUR + 10 * 60_000;
    await tick();
    expect(launched.slice(2).map((l) => [l.bot, l.text.split("\n")[0]!.slice(-8)])).toEqual([
      ["bido", "주간 요약 초안"],
    ]);
    w.clock = NOON_KST + 3 * HOUR + 20 * 60_000;
    await tick();
    expect(launched[3]).toMatchObject({ bot: "hongbungi" });
    expect(launched[3]!.text).toContain("질문 q-shorts의 답: B (차분하게)");
  });

  test("a line two asks block waits until both are answered", async () => {
    const { home, w, launched, tick, options } = world();
    askAdd(home, "q-tone", { question: "톤은?", options, blocks: `coupas:${SHORTS}`, now: w.clock });
    askAdd(home, "q-len", { question: "길이는?", options, blocks: `coupas:${SHORTS}`, now: w.clock });
    await tick();
    markSent(home, "q-tone", "A", w.clock + 1000);
    w.clock += 3 * HOUR;
    await tick();
    expect(launched.filter((l) => l.text.includes("쇼츠 대본 초안"))).toHaveLength(0);
    markSent(home, "q-len", "B", w.clock + 1000);
    w.clock += 3 * HOUR;
    await tick();
    expect(launched.filter((l) => l.text.includes("쇼츠 대본 초안"))).toHaveLength(1);
    const shorts = launched.find((l) => l.text.includes("쇼츠 대본 초안"))!;
    expect(shorts.text).toContain("질문 q-tone의 답: A (밝게).");
    expect(shorts.text).toContain("질문 q-len의 답: B (차분하게).");
  });
});

describe("autopilot: failures are handled by kind", () => {
  test("three limits in a row on one line stop it: a fixed error read as a limit never loops", async () => {
    const { home, w, launched, ran, tick } = world();
    await tick();
    const lines: string[] = [];
    for (let i = 0; i < 3; i++) {
      const handed = launched.at(-1)!;
      ran(w.clock + 1000, handed.text, "failed", { kind: "ratelimit", output: "usage limit reached" });
      w.clock += IDLE_CHECK_MS;
      lines.push((await tick())[0]!);
      w.clock += HOUR;
      await tick();
    }
    expect(lines[2]).toBe(
      "[AUTOPILOT 실패] hongbungi coupas: 쇼츠 대본 초안 (한도 3번 연속: usage limit reached) -> 멈춤: 한도가 아닌 고정 오류일 수 있으니 확인해 주세요",
    );
    expect(readAssignments(home).findLast((a) => a.kind === "release")).toMatchObject({ final: true });
    w.clock += 3 * HOUR;
    await tick();
    expect(launched.filter((l) => l.text.includes("쇼츠 대본 초안"))).toHaveLength(3);
  });

  test("a usage limit is not retried: the bot rests until the reset, then gets the same line first, not counted", async () => {
    const { home, w, launched, ran, tick } = world();
    await tick();
    const reset = NOON_KST + HOUR;
    ran(NOON_KST + 1000, launched[0]!.text, "failed", {
      kind: "ratelimit",
      resumeAt: iso(reset),
      output: `Claude usage limit reached. resets ${iso(reset)}`,
    });
    w.clock += IDLE_CHECK_MS;
    expect((await tick())[0]).toBe(
      `[AUTOPILOT 한도] hongbungi coupas: 쇼츠 대본 초안 (failed: Claude usage limit reached. resets ${iso(reset)}) -> 재시도 안 함, ${iso(reset).slice(0, 16)}Z에 자동 재개`,
    );
    expect(readAssignments(home).at(-1)).toMatchObject({ kind: "release", failure: "ratelimit", resumeAt: reset });
    w.clock = reset - 60_000;
    await tick();
    expect(launched).toHaveLength(1);

    w.clock += IDLE_CHECK_MS;
    expect(await tick()).toContain("[AUTOPILOT] 유휴 봇 배정: hongbungi 한도 풀림 -> coupas: 쇼츠 대본 초안");
    expect(launched[1]!.text).toContain("사용 한도가 풀려 다시 맡김.");
    ran(w.clock + 1000, launched[1]!.text, "failed");
    w.clock += IDLE_CHECK_MS;
    expect((await tick())[0]).toBe("[AUTOPILOT 실패] hongbungi coupas: 쇼츠 대본 초안 (failed) -> 다시 배정 대기");
  });

  test("a failure that needs fixing stops the line at once with its cause; it is never handed out again", async () => {
    const { home, w, launched, ran, tick } = world();
    await tick();
    ran(NOON_KST + 1000, launched[0]!.text, "failed", { kind: "fatal", output: "Traceback\nImportError: no chat" });
    w.clock += IDLE_CHECK_MS;
    expect((await tick())[0]).toBe(
      "[AUTOPILOT 실패] hongbungi coupas: 쇼츠 대본 초안 (고쳐야 풀림: ImportError: no chat) -> 즉시 멈춤: 원인을 고친 뒤 로드맵 줄을 고치거나 [x]로 닫아 주세요",
    );
    expect(readAssignments(home).at(-1)).toMatchObject({ kind: "release", failure: "fatal", final: true });
    w.clock += 3 * HOUR;
    await tick();
    expect(launched.filter((l) => l.text.includes("쇼츠 대본 초안"))).toHaveLength(1);
  });

  test("a transient failure, already retried by dori delegate, counts toward the two-failures rule", async () => {
    const { w, launched, ran, tick } = world();
    await tick();
    ran(NOON_KST + 1000, launched[0]!.text, "failed", { kind: "transient", output: "Gateway disconnected" });
    w.clock += IDLE_CHECK_MS;
    expect((await tick())[0]).toBe(
      "[AUTOPILOT 실패] hongbungi coupas: 쇼츠 대본 초안 (failed, 잠깐 문제 재시도 후에도: Gateway disconnected) -> 다시 배정 대기",
    );
    w.clock = NOON_KST + 3 * HOUR;
    await tick();
    const again = launched.findLast((l) => l.text.includes("쇼츠 대본 초안"))!;
    ran(w.clock + 1000, again.text, "failed", { kind: "transient", output: "Gateway disconnected" });
    w.clock += IDLE_CHECK_MS;
    expect((await tick())[0]).toContain("-> 2번 실패해 멈춤");
  });
});

describe("autopilot: only lines that can go first are held for it", () => {
  test("a [pr] line is free once its ask is answered; a gone bot's line goes to its own bot; a reset line waits for its bot", async () => {
    const both = `# 쿠파스\n- 담당: hongbungi, bido\n\n## 다음 할 일\n- [ ] [pr] 큐 스크립트 검사\n- [ ] 쇼츠 대본 초안\n- [ ] 반응 기록 표 정리\n`;
    const { home, w, options } = world(both, ["hongbungi", "bido"]);
    const PR = taskId("coupas", "큐 스크립트 검사");
    const TABLE = taskId("coupas", "반응 기록 표 정리");
    const bots = ["hongbungi", "bido"];
    const held = () => heldKeys(home, loadRoadmaps(home), readAssignments(home), w.clock, bots);
    askAdd(home, "q-pr", { question: "검사 기준?", options, blocks: `coupas:${PR}`, now: w.clock });
    expect(held().has(`coupas:${PR}`)).toBe(true);
    markSent(home, "q-pr", "A", w.clock + 1);
    expect(held().has(`coupas:${PR}`)).toBe(false);

    const base = { project: "coupas", text: "", reason: "idle" as const };
    recordAssignment(home, { ...base, at: w.clock, task: SHORTS, kind: "delegate", bot: "gone" });
    askAdd(home, "q-shorts", { question: "톤은?", options, blocks: `coupas:${SHORTS}`, now: w.clock });
    markSent(home, "q-shorts", "A", w.clock + 2);
    const firsts = () => firstLines(home, loadRoadmaps(home), readAssignments(home), w.clock, bots);
    expect(firsts().map((f) => [f.t.id, f.bot, f.reason])).toEqual([[SHORTS, "hongbungi", "answered"]]);

    const release = { ...base, task: TABLE, kind: "release" as const, failure: "ratelimit" as const, bot: "bido" };
    recordAssignment(home, { ...release, at: w.clock, resumeAt: w.clock + 3 });
    w.clock += 10;
    expect(held().has(`coupas:${TABLE}`)).toBe(true);
    expect(firsts().find((f) => f.t.id === TABLE)).toMatchObject({ bot: "bido", reason: "resume" });
  });
});
