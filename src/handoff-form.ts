/**
 * The one handoff form (docs/handoff.md), written when a lead rotates and when a lane ends: six sections for the next
 * reader, and a json block at the end for the parts a command reads (what must stay alive, the next three things).
 */
export const HANDOFF_SECTIONS = [
  "진행 중인 일",
  "끝난 일",
  "열린 질문",
  "살아 있어야 할 감시",
  "다음 할 일",
  "이상했던 점",
] as const;

/**
 * `pid`: a process; `unit`: a systemd user unit (service or timer); `dori-timer`: an entry of `dori timer list`;
 * `http`: an address that must answer 200 (a page served by a process whose pid changes with every session).
 */
const WATCH_KINDS = ["pid", "unit", "dori-timer", "http"] as const;
type WatchKind = (typeof WATCH_KINDS)[number];

export type Watch = {
  readonly name: string;
  readonly kind: WatchKind;
  readonly check: string;
  readonly pid?: number;
  readonly unit?: string;
  readonly id?: string;
  readonly url?: string;
};
export type HandoffData = { readonly watches: readonly Watch[]; readonly next: readonly string[] };

export const HANDOFF_FORM = `# 인계: <누가>, <언제>

## 진행 중인 일
- <일>: <지금 상태>. 이어받는 쪽이 할 일: <...>

## 끝난 일
- <일>: <증거(PR, 커밋, 파일)>

## 열린 질문
- <질문>: <누가 답하나, 답이 어디로 오나>

## 살아 있어야 할 감시
- <이름>: <무엇을 지키나> (확인: <명령>)

## 다음 할 일
1. <...>
2. <...>
3. <...>

## 이상했던 점
- <평소와 달랐던 것. 없으면 "없음">

\`\`\`json
{
  "watches": [
    { "name": "duty 반복", "kind": "pid", "pid": 12345, "check": "ps -p 12345" },
    { "name": "dori-watchdog", "kind": "unit", "unit": "dori-watchdog.timer", "check": "systemctl --user is-active dori-watchdog.timer" },
    { "name": "PR 리뷰 독촉", "kind": "dori-timer", "id": "pr-nudge", "check": "dori timer list" },
    { "name": "키 입력 페이지", "kind": "http", "url": "http://127.0.0.1:4019/", "check": "curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4019/" }
  ],
  "next": ["<다음 할 일 1>", "<다음 할 일 2>", "<다음 할 일 3>"]
}
\`\`\`
`;

export const HANDOFF_FORM_RULE =
  `칸은 이 순서의 '## ' 제목 여섯 개다: ${HANDOFF_SECTIONS.join(" / ")}. ` +
  '맨 끝에 ```json 블록 하나를 두고 "watches"(살아 있어야 할 감시: name, kind 가 pid 면 pid, unit 이면 systemd 사용자 unit, ' +
  'dori-timer 면 id, http 면 200 이 와야 하는 주소 url(http:// 또는 https://, 아이디·비밀번호는 넣지 않는다), 그리고 확인 명령 check; 없으면 []) 와 "next"(다음 할 일 1~3개) 를 적는다.';

const str = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** An http or https address with no user or password in it (check prints the address, so it must hold no secret). */
const httpUrl = (v: unknown): boolean => {
  if (!str(v) || !URL.canParse(v)) return false;
  const u = new URL(v);
  return (u.protocol === "http:" || u.protocol === "https:") && u.username === "" && u.password === "";
};

function watchProblems(w: unknown, i: number): string[] {
  if (typeof w !== "object" || w === null) return [`watches[${i}] is not an object`];
  const get = (k: string): unknown => Reflect.get(w, k);
  const kind = get("kind");
  const out: string[] = [];
  if (!str(get("name"))) out.push(`watches[${i}].name is missing`);
  if (!str(get("check"))) out.push(`watches[${i}].check is missing`);
  if (!WATCH_KINDS.includes(kind as WatchKind)) out.push(`watches[${i}].kind must be one of ${WATCH_KINDS.join(", ")}`);
  const pid = get("pid");
  if (kind === "pid" && !(Number.isInteger(pid) && (pid as number) > 0))
    out.push(`watches[${i}].pid must be a process id`);
  if (kind === "unit" && !str(get("unit"))) out.push(`watches[${i}].unit is missing`);
  if (kind === "dori-timer" && !str(get("id"))) out.push(`watches[${i}].id is missing`);
  if (kind === "http" && !httpUrl(get("url"))) out.push(`watches[${i}].url must be an http(s) address without a login`);
  return out;
}

/** The form's problems (missing sections, a missing or malformed json block), and its json part when that holds. */
export function parseHandoff(text: string): { data?: HandoffData; problems: string[] } {
  const problems = HANDOFF_SECTIONS.filter((s) => !new RegExp(`^## ${s}\\s*$`, "m").test(text)).map(
    (s) => `section "## ${s}" is missing`,
  );
  const block = [...text.matchAll(/^```json\s*\n([\s\S]*?)^```/gm)].at(-1)?.[1];
  if (block === undefined) return { problems: [...problems, "the ```json block is missing"] };
  let raw: unknown;
  try {
    raw = JSON.parse(block);
  } catch (e) {
    return { problems: [...problems, `the json block does not parse: ${e instanceof Error ? e.message : String(e)}`] };
  }
  const watches: unknown = typeof raw === "object" && raw !== null ? Reflect.get(raw, "watches") : undefined;
  const next: unknown = typeof raw === "object" && raw !== null ? Reflect.get(raw, "next") : undefined;
  if (!Array.isArray(watches)) problems.push('"watches" must be a list ([] when nothing must stay alive)');
  else problems.push(...watches.flatMap(watchProblems));
  if (!Array.isArray(next) || next.length < 1 || next.length > 3 || !next.every(str))
    problems.push('"next" must list 1 to 3 things to do');
  return problems.length > 0
    ? { problems }
    : { data: { watches: watches as Watch[], next: next as string[] }, problems };
}
