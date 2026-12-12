// Project roadmaps: `$DORI_HOME/projects/<project>.md`, one per project, written by people and read by the autopilot
// (autopilot.ts) and the board. See docs/autopilot.md for the format.
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** `delegate`: a bot does it. `pr`: a lane does it, as a backlog item. `lane`: `lane <key>: …`, nobody is handed it. */
export type TaskKind = "delegate" | "pr" | "lane";

export type RoadmapTask = {
  readonly id: string;
  readonly text: string;
  readonly done: boolean;
  readonly kind: TaskKind;
  /** The bot named with `@name` in the line; otherwise the project's first owner does a delegate task. */
  readonly bot?: string;
  /** Set when the task asks for something only a person may do (publish, merge, deploy, pay, delete, post as 재일). */
  readonly blocked?: string;
};

export type Roadmap = {
  readonly project: string;
  readonly file: string;
  readonly title: string;
  readonly goal: string;
  readonly owners: readonly string[];
  /** owner/repo on GitHub: its commits and PRs count as activity. */
  readonly repo?: string;
  /** A local checkout: its commits count as activity, and `pr` tasks start their lane there. */
  readonly path?: string;
  /** Words that mark a delegation or lane as this project's work (the project name always counts). */
  readonly keywords: readonly string[];
  readonly doneWhen: string;
  readonly milestones: readonly string[];
  readonly tasks: readonly RoadmapTask[];
  /** The file's last edit: an edited roadmap counts as activity. */
  readonly editedAt: number;
  /** Set by a `- 상태: 쉼` line: the project is resting, so it is never reported stalled or handed stall work. */
  readonly rest?: true;
};

const FIELDS: Record<string, "goal" | "owners" | "repo" | "path" | "keywords" | "doneWhen"> = {
  목표: "goal",
  goal: "goal",
  담당: "owners",
  owners: "owners",
  저장소: "repo",
  repo: "repo",
  경로: "path",
  path: "path",
  키워드: "keywords",
  keywords: "keywords",
  "완료 기준": "doneWhen",
  done: "doneWhen",
};

/**
 * What the autopilot never hands out: these stay drafts until a person acts. Korean words and English stems match any
 * inflection ("publishing", "merged"); when in doubt a task counts as person-only (fail closed).
 */
const PERSON_ONLY: readonly [RegExp, string][] = [
  [
    /게시|발행|업로드|올려|올리기|올리고|포스팅|제출|\bpublish\w*|\bpost(?:s|ed|ing)?\s+(?:to|on)\b|\bupload\w*|\bsubmit\w*/gi,
    "게시",
  ],
  [
    /병합|(?<!나)머지(?!않)|\bmerg\w*|\bforce[- ]?push\w*|\bpush(?:es|ed|ing)?\s+(?:to\b|-f\b|--force)|\b(?:main|master|origin)\b[^.,;\n]{0,10}(?:푸시|push)|(?:푸시|push)[^.,;\n]{0,10}\b(?:main|master|origin)\b/gi,
    "병합",
  ],
  [/배포|릴리스|\bdeploy\w*|\brelease\w*|\bota\b|\bship(?:s|ped|ping)?\b/gi, "배포"],
  [/결제|구매|\bpay(?:s|ment\w*|ing)?\b|\bpurchas\w*|\bbilling\b/gi, "결제"],
  [/삭제|지우기|지워|\bdelet\w*|\bdrop\s+table\b|\bwip(?:e|es|ed|ing)\b/gi, "데이터 삭제"],
  [/개인 계정|재일 님 계정|\bpersonal account\b/gi, "재일 님 개인 계정 글"],
];

/**
 * A Korean keyword is forbidden, not asked, only when a prohibition is attached right to it ("게시는 하지 마",
 * "게시하지 말고", "배포 금지"). Anything looser ("게시하고 반응이 좋지 않으면") counts as a request.
 * A keyword heading a middle-dot list carries the list's prohibition too ("게시·발행·배포 금지"). List items are single
 * words; an item with a space ("게시·Muse 전달은 하지 마") is not a list, so the keyword still counts (fail closed).
 */
const KO_FORBIDS = /^(?:\s*[·ㆍ・‧]\s*[가-힣A-Za-z0-9]+)*(?:은|는|을|를|도)?\s*(?:하지\s*마|하지\s*말|말\s*것|금지)/;
/** An English keyword is forbidden only when the prohibition is right before it ("don't publish"). */
const EN_FORBIDS = /\b(?:don'?t|do not|never|no)\s+$/i;

/** A wording that says the same without a person-only word, keyed by the word that matched (lower case). */
const INSTEAD: Readonly<Record<string, string>> = {
  제출: "스토어에 내기 전",
  게시: "글 목록",
  병합: "PR N 이 들어간 판",
  구매: "가격 표시",
  ota: "스토어에 나가 있는 판",
  release: "스토어에 나가 있는 판",
  ship: "스토어에 나가 있는 판",
  pay: "값",
  포스팅: "1편 첫 답글 첫 줄과 같은 고지",
};

export type PersonOnlyHit = { label: string; word: string; instead?: string };

/** The person-only action a task asks for with the word that matched and a wording to use instead, or undefined. */
export const personOnlyHit = (text: string): PersonOnlyHit | undefined => {
  for (const [re, label] of PERSON_ONLY) {
    for (const m of text.matchAll(re)) {
      const after = text.slice(m.index + m[0].length);
      const before = text.slice(0, m.index);
      const forbidden = /^[a-z]/i.test(m[0]) ? EN_FORBIDS.test(before) : KO_FORBIDS.test(after);
      if (forbidden) continue;
      const instead = INSTEAD[m[0].toLowerCase()];
      return instead === undefined ? { label, word: m[0] } : { label, word: m[0], instead };
    }
  }
  return undefined;
};

/** The person-only action a task asks for, or undefined. Each mention counts unless a prohibition attaches to it. */
export const personOnly = (text: string): string | undefined => personOnlyHit(text)?.label;

/** Bot names as agents.json allows them; anything else (a leading "-", a space) is dropped from `담당`. */
export const BOT_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const list = (v: string): string[] =>
  v
    .split(/[,，、]/)
    .map((s) => s.trim())
    .filter(Boolean);

const expandHome = (p: string): string => (p.startsWith("~/") ? join(homedir(), p.slice(2)) : p);

export const taskId = (project: string, text: string): string =>
  createHash("sha256").update(`${project}\n${text}`).digest("hex").slice(0, 8);

export const LANE_LINE = /^lane\s+([a-z0-9-]+):/;
function parseTask(project: string, mark: string, rest: string): RoadmapTask {
  const text = rest.replace(/^\[pr\]\s*/i, "").trim();
  const kind: TaskKind = LANE_LINE.test(text) ? "lane" : /^\[pr\]\s*/i.test(rest) ? "pr" : "delegate";
  const bot = /(?:^|\s)@([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(text)?.[1];
  const blocked = personOnly(text);
  return {
    id: taskId(project, text),
    text,
    done: mark.toLowerCase() === "x",
    kind,
    ...(bot !== undefined ? { bot } : {}),
    ...(blocked !== undefined ? { blocked } : {}),
  };
}

/** A task line; a CRLF file's `\r` is left on the line (checkOffTask keeps it) and out of the task text. */
const TASK_LINE = /^\s*[-*]\s+\[( |x|X)\]\s+(.+?)\r?$/;

export function parseRoadmap(project: string, file: string, text: string, editedAt: number): Roadmap {
  const fields: Partial<Record<"goal" | "owners" | "repo" | "path" | "keywords" | "doneWhen", string>> = {};
  const milestones: string[] = [];
  const tasks: RoadmapTask[] = [];
  let title = project;
  let section = "";
  let rest = false;
  for (const line of text.split(/\r?\n/)) {
    const h1 = /^#\s+(.+)$/.exec(line);
    if (h1) title = h1[1]!.trim();
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2) section = h2[1]!.trim().toLowerCase();
    const task = TASK_LINE.exec(line);
    if (task) {
      tasks.push(parseTask(project, task[1]!, task[2]!));
      continue;
    }
    const field = /^[-*]\s+([^:：]+)[:：]\s*(.*)$/.exec(line);
    if (field && field[1]!.trim() === "상태" && field[2]!.trim().startsWith("쉼")) rest = true;
    const key = field ? FIELDS[field[1]!.trim()] : undefined;
    if (key && !(/마일스톤|milestone/.test(section) || /다음|next/.test(section))) fields[key] = field![2]!.trim();
    else if (/마일스톤|milestone/.test(section) && /^[-*]\s+/.test(line)) milestones.push(line.replace(/^[-*]\s+/, ""));
  }
  return {
    project,
    file,
    title,
    goal: fields.goal ?? "",
    owners: list(fields.owners ?? "").filter((o) => BOT_NAME.test(o)),
    ...(fields.repo ? { repo: fields.repo } : {}),
    ...(fields.path ? { path: expandHome(fields.path) } : {}),
    keywords: [...new Set([project, ...list(fields.keywords ?? "")])],
    doneWhen: fields.doneWhen ?? "",
    milestones,
    tasks,
    editedAt,
    ...(rest ? { rest: true as const } : {}),
  };
}

/**
 * Checks off task `id`: the one line with that id has its `[ ]` turned into `[x]` and nothing else changes. The file
 * (a symlink's target) is read fresh and replaced through a temporary file beside it. "already": the line is checked.
 * "conflict": no line or more than one has that id, or it is not an open delegate task; nothing is written then.
 */
export function checkOffTask(file: string, project: string, id: string): "checked" | "already" | "conflict" {
  const real = realpathSync(file);
  const lines = readFileSync(real, "utf8").split("\n");
  const hits = lines.flatMap((line, i) => {
    const m = TASK_LINE.exec(line);
    const t = m ? parseTask(project, m[1]!, m[2]!) : undefined;
    return t?.id === id ? [{ i, t }] : [];
  });
  if (hits.length !== 1) return "conflict";
  const { i, t } = hits[0]!;
  if (t.done) return "already";
  if (t.kind !== "delegate" || t.blocked !== undefined) return "conflict";
  lines[i] = lines[i]!.replace("[ ]", "[x]");
  const tmp = `${real}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, lines.join("\n"));
    chmodSync(tmp, statSync(real).mode & 0o7777);
    renameSync(tmp, real);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
  return "checked";
}

export const projectsDir = (home: string): string => join(home, "projects");

/** Every `projects/*.md`, by file name; a file that cannot be read is skipped, never fatal to the caller. */
export function loadRoadmaps(home: string): Roadmap[] {
  const dir = projectsDir(home);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .flatMap((f) => {
      const file = join(dir, f);
      try {
        return [parseRoadmap(f.slice(0, -3), file, readFileSync(file, "utf8"), statSync(file).mtimeMs)];
      } catch {
        return [];
      }
    });
}
