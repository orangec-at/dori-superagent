/** The notices a write's answer shows: on the page (the `sent` key) and on a card board.js updates in place. */
const FLASH: Record<string, string> = {
  decide: "결정을 도리도라에게 보냈어요.",
  request: "도리도라에게 보냈어요. 답은 이 대화에 와요.",
  queued: "도리도라가 일하는 중이라 수신함에 넣었어요. 손이 비면 바로 전달돼요.",
  held: "전달이 확인되지 않았어요. 다시 누르지 말고 lead 화면을 확인해 주세요(dori inbox list lead).",
  failed: "도리도라에게 보내지 못했어요. 다시 보내 주세요.",
  backlog: "백로그에 반영했어요.",
  coupas: "기록했어요.",
  chan: "채널에 보냈어요.",
  cfailed: "채널로 보내지 못했어요. 잠시 뒤 다시 보내 주세요.",
};
const BAD_FLASH: ReadonlySet<string> = new Set(["held", "failed", "cfailed"]);

/** The notice of a write's answer, for a card board.js updates in place. */
export const flashNote = (key: string): { note: string; bad: boolean } => ({
  note: FLASH[key] ?? "",
  bad: BAD_FLASH.has(key),
});

/** The notice paragraph for the page, empty for an unknown key. */
export const flashHtml = (key: string | undefined): string =>
  key && FLASH[key] ? `<p class="flash${BAD_FLASH.has(key) ? " bad" : ""}">${FLASH[key]}</p>` : "";
