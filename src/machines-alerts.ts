import type { MachineState } from "./machines-collect.ts";

/** What was already told about one computer: its charger (on/off), that it is gone, that its battery is low. */
export type AlertMark = { ac?: "on" | "off"; gone?: boolean; low?: boolean };
export type AlertMarks = Record<string, AlertMark>;

/** Misses in a row (one a minute) before a computer is told as gone. */
export const GONE_AFTER = 3;
export const LOW_PCT = 20;

const hm = (minutes: number): string =>
  minutes >= 60 ? `${Math.floor(minutes / 60)}시간 ${minutes % 60}분` : `${minutes}분`;

/**
 * The alert one collection owes for a computer, told once per change: the charger lost power (on → off), the battery
 * fell under 20% on battery, it went unseen GONE_AFTER times in a row, it came back or its charger did. The first
 * reading of a charger only records it. `text` is null when nothing changed worth telling; `mark` is what to record
 * once the text was sent (or at once when there is none).
 */
export function alertFor(m: MachineState, mark: AlertMark): { mark: AlertMark; text: string | null } {
  const next: AlertMark = { ...mark };
  const lines: string[] = [];
  if (!m.up) {
    if (m.misses >= GONE_AFTER && !mark.gone) {
      lines.push(`⚠️ ${m.name} 안 보여요(전원·네트워크 확인)`);
      next.gone = true;
    }
    return { mark: next, text: lines.join("\n") || null };
  }
  if (mark.gone) {
    lines.push(`✅ ${m.name} 다시 켜짐`);
    next.gone = false;
  }
  const p = m.reading?.power;
  if (m.battery && p && p.ac !== null) {
    const pct = p.pct === null ? "" : `, 배터리 ${p.pct}%`;
    const left = !p.ac && p.minutes !== null ? `, 남은 시간 ${hm(p.minutes)}` : "";
    const dropped = !p.ac && mark.ac === "on";
    const low = !p.ac && p.pct !== null && p.pct < LOW_PCT;
    if (dropped) lines.push(`⚠️ ${m.name} 충전기 전기 끊김${pct}${left}`);
    else if (low && !mark.low) lines.push(`⚠️ ${m.name} 배터리 ${p.pct}% (${LOW_PCT}% 아래, 충전기 없음)${left}`);
    if (p.ac && mark.ac === "off") lines.push(`✅ ${m.name} 충전 중(충전기 다시 연결)${pct}`);
    next.ac = p.ac ? "on" : "off";
    next.low = low;
  }
  return { mark: next, text: lines.join("\n") || null };
}
