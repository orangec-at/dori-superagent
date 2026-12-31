import { Refusal } from "./refusal.ts";

/**
 * The areas (갈래) a document is filed under, in the order the 문서 tab's chips show them: the front matter's `area`,
 * one key or two with a comma. Apart from `project`, which other tools read. `dori doc add --area`, the board's API and
 * the chips all take them from here.
 */
export const AREAS = [
  {
    key: "work",
    label: "업무용",
    what: "우리 사업과 팀을 굴리는 일: 하루 브리핑, 벌이 찾기, 도리 팀과 봇, 장비, 보드",
  },
  { key: "study", label: "공부용", what: "읽고 배우려고 정리한 것: 책, 강의, 영상, AI 소식, 개념" },
  { key: "drawhatha", label: "드로우하타", what: "드로우하타 앱, 블로그, 알리기" },
  { key: "yogaday", label: "요가데이", what: "요가데이와 요가원을 상대로 하는 일" },
  { key: "boomhill", label: "붐힐", what: "붐힐대전과 게임 만들기 자료" },
  { key: "me", label: "나와 재일 앱", what: "나를 알아 가는 기록, 회고와 계획, 둘의 일, 재일 앱" },
  { key: "x", label: "X와 글쓰기", what: "X 계정 키우기, 글 재료, 말투, 뉴스레터" },
  { key: "closed", label: "접은 일", what: "접거나 멈춘 일" },
] as const;

const AREAS_MAX = 2;
const isArea = (v: string): boolean => AREAS.some((a) => a.key === v);

/** The first two areas a front matter's `area` names; a key that is not an area is left out. */
export const areasIn = (v: string | undefined): string[] =>
  [...new Set((v ?? "").split(",").map((k) => k.trim()))].filter(isArea).slice(0, AREAS_MAX);

/** A refusal that shows every area with its meaning, for the caller to pick from. */
export const areaRefusal = (why: string): Refusal =>
  new Refusal(
    `${why}; give --area with one of these (twice for two):\n${AREAS.map((a) => `  ${a.key.padEnd(10)} ${a.label}: ${a.what}`).join("\n")}`,
  );

/** The areas asked for with --area, each one known and at most two; anything else is refused. */
export function askedAreas(values: string[]): string[] {
  const keys = [...new Set(values.flatMap((v) => v.split(",")).map((k) => k.trim()))];
  const unknown = keys.find((k) => !isArea(k));
  if (unknown !== undefined) throw areaRefusal(`unknown --area ${JSON.stringify(unknown)}`);
  if (keys.length > AREAS_MAX) throw areaRefusal(`a document has at most ${AREAS_MAX} areas`);
  return keys;
}
