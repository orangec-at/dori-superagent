import { HANDOFF_FORM_RULE } from "./handoff-form.ts";

/**
 * Asks for a self-contained handoff of today's state in the one handoff form (handoff-form.ts); what holds every day
 * goes to the operations document `ops`. `dori`: the command the lead runs dori with.
 */
export const handoffRequest = (file: string, ops: string, dori: string): string =>
  `[LEAD ROTATE] 이 lead 세션은 곧 새 세션으로 교체된다. 새 일은 시작하지 말고 두 파일을 써 줘. ` +
  `1) 인수인계 문서 ${file}: 오늘의 상태만, lead 교대와 lane 종료가 함께 쓰는 인계 꼴로 쓴다(빈 꼴: ${dori} handoff form). ` +
  `${HANDOFF_FORM_RULE} ` +
  "진행 중인 일: lane, PR, 백그라운드 작업과 각각의 상태, 새 세션이 할 일. 열린 질문: 답해야 할 주소([reply=...] 봉투, 약속한 답)와 기다리는 결정. " +
  "살아 있어야 할 감시: 지금 도는 pid, systemd 타이머·서비스, dori 타이머, 200 이 와야 하는 주소(pid 가 세션마다 바뀌는 페이지는 pid 대신 http)를 이름과 확인 명령까지(새 세션이 맨 먼저 확인한다). " +
  "이상했던 점: 오늘만의 주의. " +
  "그 자체로 완결되게 쓴다: 앞선 인수인계 문서를 읽으라고 가리키지 않는다. 지금도 유효한 내용은 가리키지 말고 옮겨 적고, 끝났거나 낡은 것은 뺀다. " +
  `2) 상시 운영 문서 ${ops}: 날마다 같은 내용(연락·답장 방법, 사람과 권한 규칙, 병합·반영 절차, 상시 주의)을 담는다. ` +
  "없으면 만들고, 있으면 바뀐 곳만 고치고 낡은 줄은 지운다. 이 내용은 인수인계 문서에 다시 쓰지 않는다. " +
  "새 세션은 첫 메시지로 두 문서의 경로를 받아 읽고 그것만 보고 이어서 일한다. " +
  "인수인계 문서는 3만 자를 넘기지 않는다: 길어지면 끝난 일과 경위를 빼고, 자세한 기록은 PR·파일 경로로 가리킨다. " +
  `다 쓰면 ${dori} handoff check ${file} 로 꼴을 확인하고(HANDOFF_BAD 줄이 없어야 한다) 멈춰.`;

/** The new lead's first message: check the handoff's watches are alive before anything else, then read and go on. */
export const rotatedHeader = (docs: string, dori: string, file: string): string =>
  `[LEAD ROTATED] 이전 lead 세션의 ${docs}다. 먼저 ${dori} handoff check ${file} 를 돌려 인계 문서의 감시 목록(pid, 서비스, 타이머, 주소)이 ` +
  "살아 있는지 확인하고, DEAD 가 있으면 다시 켜거나 사람에게 알린 다음에 새 일을 잡아. 그런 다음 read 도구로 끝까지 읽고 이어서 lead로 일해.";
