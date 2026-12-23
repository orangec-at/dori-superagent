/** What a refused pin says, by the answer's status (0: no answer at all). */
export const pinNote = (status: number): string =>
  status === 409
    ? "고정이 그사이 바뀌었어요. 지금 상태를 다시 읽었어요."
    : status === 423
      ? "고정 목록 파일을 읽을 수 없어 바꾸지 못했어요. 도리에게 알려 주세요."
      : "고정을 바꾸지 못했어요. 다시 눌러 주세요.";

/**
 * Where the note goes: above the list whose rows hold the pins, or, for a document open without the list beside it (its
 * pin is in the top bar, pressed from anywhere in the page), stuck under that bar (app.css).
 */
export const pinNoteClass = (listBeside: boolean, item: string | null): string =>
  !listBeside && item ? "dd pinnote stuck" : "dd pinnote";
