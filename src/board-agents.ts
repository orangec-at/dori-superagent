import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Agent } from "./agents.ts";
import { type BotCard, decodeEscapes, delegateSummary, delegations, firstLine } from "./board-bots.ts";
import type { ChatMessage } from "./board-chat.ts";
import type { GatewayLookup } from "./board-gateway.ts";
import { briefTitle } from "./board-hub-state.ts";
import { type LeadSeen, leadSeen } from "./board-lead-seen.ts";
import { museInbox } from "./board-mission-sources.ts";
import { auditTime, type BotRule, botRules, lastDrop, musePresence, type Scope } from "./board-presence.ts";
import { lanePrs } from "./board-prs.ts";
import { NO_ASSIGNMENT } from "./board-status.ts";
import { type RunningDelegation, runningDelegations, tailJson } from "./running-delegations.ts";
import type { Store } from "./store.ts";

/**
 * The 에이전트 tab: one row per agent saying whether it is at work, waiting or silent, what it is doing in one line and
 * when it last did something. Read only from files the harness already writes; a fact no file records is shown as
 * 기록 없음 (null), never guessed.
 */
export type AgentState = "working" | "waiting" | "silent" | "stopped" | "blocked";
export const STATE_WORD: Record<AgentState, string> = {
  working: "작업 중",
  waiting: "대기",
  silent: "응답 없음",
  stopped: "멈춤",
  blocked: "막아 둠",
};
export type AgentLink = { label: string; href: string };
/**
 * `href`: the agent's record on the board (none for Muse); `detail`: the lines its row unfolds to. A bot and Muse also
 * have `atWord`, what `at` is the time of; `unread`, its messages not read yet (null: it has no inbox, it works when
 * called); and `scope`, how far it may go on its own (null: no rule found).
 */
export type AgentActivity = {
  id: string;
  kind: "lead" | "lane" | "bot" | "muse";
  name: string;
  sub: string;
  state: AgentState | null;
  line: string | null;
  detail: string[];
  at: number | null;
  links: AgentLink[];
  href: string | null;
  presence?: { atWord: string; unread: number | null; scope: Scope | null };
};

/** Activity older than this is dimmed on the tab. */
export const STALE_MS = 24 * 3_600_000;
/** A working lane this quiet has stopped answering (the same two hours the work tab calls 조용함). */
const LANE_QUIET_MS = 2 * 3_600_000;
/** The lead has left no record, or not answered the operator's message, in this long. */
const LEAD_ANSWER_MS = 30 * 60_000;
/** A request Muse has not answered in this long. */
const MUSE_ANSWER_MS = 6 * 3_600_000;
/** A delegation still open this long past its timeout: the process that ran it died without writing its end. */
const RUN_GRACE_MS = 60_000;
const LINKS_MAX = 3;

const one = (s: string): string => firstLine(decodeEscapes(s));
const urls = (s: string): string[] => [...new Set(s.match(/https?:\/\/[^\s"'<>)\]]+/g) ?? [])].slice(0, LINKS_MAX);

/**
 * The lead, by its newest record (leadSeen, as its 사무실 seat): at work while that or a board message is recent, and
 * 응답 없음 only when the operator's message is newer than everything it did since.
 */
function lead(chat: ChatMessage[], seen: LeadSeen | null, working: number, now: number): AgentActivity {
  const last = chat.at(-1);
  const at = Math.max(last?.at ?? 0, seen?.at ?? 0) || null;
  const recent = (t: number): boolean => now - t < LEAD_ANSWER_MS;
  const asked = last?.from === "operator" && (recent(last.at) || last.at === at);
  const state: AgentState | null = at === null ? null : recent(at) ? "working" : asked ? "silent" : "waiting";
  return {
    id: "lead",
    kind: "lead",
    name: "도리도라",
    sub: `리드 · lane ${working}개 진행 중`,
    state,
    line: asked ? `${state === "working" ? "요청 처리 중" : "답 없음"} · ${one(last.text)}` : (seen?.what ?? null),
    detail: last ? [`${last.from === "operator" ? "재일 님" : "도리도라"}: ${decodeEscapes(last.text).trim()}`] : [],
    at,
    links: [],
    href: "/?c=lead",
  };
}

function lanes(store: Store, now: number): AgentActivity[] {
  return store
    .lanes()
    .filter((l) => l.status !== "done")
    .sort((a, b) => b.lastActivityAt - a.lastActivityAt)
    .map((l) => {
      const title = briefTitle(l.brief, l.key);
      const report = l.log.filter((e) => e.kind === "report").at(-1);
      const state: AgentState =
        l.status === "lost" || (l.status === "working" && now - l.lastActivityAt > LANE_QUIET_MS)
          ? "silent"
          : l.status === "working"
            ? "working"
            : "waiting";
      const said = l.status === "ready" && l.final ? `READY ${one(l.final.text)}` : report ? one(report.text) : "";
      return {
        id: `lane:${l.key}`,
        kind: "lane",
        name: l.key,
        sub: `lane · 패널 ${l.paneId || "기록 없음"}`,
        state,
        line: [title, said].filter(Boolean).join(" — ") || null,
        detail: [
          `브리프: ${title ?? "기록 없음"}`,
          `최근 보고: ${report ? one(report.text) : "기록 없음"}`,
          ...(l.status === "ready" && l.final ? [`READY: ${one(l.final.text)}`] : []),
        ],
        at: l.lastActivityAt,
        links: lanePrs(l).flatMap((p) => (p.url ? [{ label: `PR #${p.num}`, href: p.url }] : [])),
        href: `/?c=${encodeURIComponent(`lane:${l.key}`)}`,
      };
    });
}

const HOUR_MS = 3_600_000;
const scopeFrom = (r: BotRule): string => `허락 근거: ${r.from ?? "확인 안 됨"}`;

/**
 * `seen`: when the bot last did something no delegation records (a messenger turn, a scheduled answer); newer than a
 * delegation that got no answer, it clears that 응답 없음, as on the 지금 tab (seatLive); with no delegation it is 대기.
 */
function bot(
  b: BotCard,
  log: ReturnType<typeof delegations>,
  running: RunningDelegation[],
  now: number,
  rule: BotRule,
  seen: number | null,
) {
  const last = log.filter((d) => d.agent === b.name).at(-1);
  // A run that died without its end is forgotten once a later delegation to the same bot ends.
  const run = running.filter((r) => r.agent === b.name && (!last || Date.parse(r.at) > Date.parse(last.at))).at(-1);
  const assigned = b.today !== null && !NO_ASSIGNMENT.test(b.today);
  const answered = last
    ? last.outcome === "ok"
      ? "답함"
      : last.outcome === "timeout"
        ? "답 없음(시간 초과)"
        : "실패"
    : "";
  const state: AgentState | null = run
    ? now <= run.until + RUN_GRACE_MS
      ? "working"
      : "silent"
    : last
      ? last.outcome === "ok"
        ? "waiting"
        : "silent"
      : assigned
        ? "waiting"
        : null;
  const recorded = run ? Date.parse(run.at) : last ? Date.parse(last.at) : null;
  const at = recorded === null ? seen : Math.max(recorded, seen ?? recorded);
  const stopped = rule.quietHours !== null && at !== null && now - at > rule.quietHours * HOUR_MS;
  const activity: AgentActivity = {
    id: `bot:${b.name}`,
    kind: "bot",
    name: b.label,
    sub: `${b.role || "봇"} · 오늘: ${b.today ?? "배정 기록 없음"}`,
    state: stopped ? "stopped" : (state === "silent" || state === null) && at !== recorded ? "waiting" : state,
    line: run
      ? `지시: ${one(run.text)} · 답 기다리는 중`
      : last
        ? `지시: ${one(last.text)} · ${answered}`
        : seen === null
          ? null
          : "지시 기록 없음",
    detail: [
      `오늘 배정: ${b.today ?? "기록 없음"}`,
      ...(b.result ? [`오늘 결과: ${b.result}`] : []),
      ...(last ? [`마지막 답: ${last.outcome === "ok" ? delegateSummary(last.output) : answered}`] : []),
      scopeFrom(rule),
    ],
    at,
    links: last ? urls(last.output).map((href) => ({ label: href.replace(/^https?:\/\//, ""), href })) : [],
    href: `/?c=${encodeURIComponent(`bot:${b.name}`)}`,
    presence: { atWord: "마지막 일", unread: null, scope: rule.scope },
  };
  return activity;
}

/** Muse: the last request the lead handed over, whether Muse sent anything back since, and when it last came by. */
function muse(home: string, now: number, rule: BotRule): AgentActivity[] {
  if (!existsSync(join(home, "muse"))) return [];
  const here = musePresence(home, now);
  const last = museInbox(home).at(-1);
  const sends = tailJson(join(home, "muse", "audit.jsonl"))
    .filter((v) => Array.isArray(v["cmd"]) && v["cmd"][0] === "send")
    .map((v) => auditTime(v["at"]))
    .filter((t) => !Number.isNaN(t));
  const reply = last ? sends.filter((t) => t > last.at).at(-1) : undefined;
  const answer: AgentState | null = !last
    ? null
    : reply !== undefined
      ? "waiting"
      : now - last.at < MUSE_ANSWER_MS
        ? "working"
        : "silent";
  return [
    {
      id: "muse",
      kind: "muse",
      name: "Muse",
      sub: `외부 협업 · ${!last ? "요청 기록 없음" : reply !== undefined ? "회신 받음" : "회신 대기"}`,
      state: here.state ?? answer,
      line: last ? `요청: ${one(last.text)}` : null,
      detail: [...(last ? [`마지막 요청: ${decodeEscapes(last.text).trim()}`] : []), scopeFrom(rule)],
      at: here.at ?? reply ?? last?.at ?? null,
      links: [],
      href: null,
      presence: { atWord: here.at === null ? "" : "마지막 접속", unread: here.unread, scope: rule.scope },
    },
  ];
}

/**
 * Every agent: the lead, its open lanes, the bots of agents.json (`agents`, their cards `bots`) and Muse when DORI_HOME
 * has a Muse inbox. `gateway`: the bots' messenger turns, when the board process reads them.
 */
export function agentActivity(
  store: Store,
  now: number,
  bots: BotCard[],
  chat: ChatMessage[],
  agents: Agent[],
  gateway?: GatewayLookup,
): AgentActivity[] {
  const rule = botRules(store.root);
  const seen = (name: string): number | null => {
    const a = agents.find((x) => x.name === name)!;
    return Math.max(gateway?.(a)?.at ?? 0, lastDrop(a) ?? 0) || null;
  };
  const open = lanes(store, now);
  const log = delegations(store.root);
  const running = runningDelegations(store.root);
  return [
    lead(chat, leadSeen(store), open.filter((l) => l.state === "working").length, now),
    ...open,
    ...bots.map((b) => bot(b, log, running, now, rule(b.name), seen(b.name))),
    ...muse(store.root, now, rule("muse")),
  ];
}
