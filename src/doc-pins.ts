import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDocId, readDoc } from "./docs.ts";

/**
 * The 문서 tab's pins: DORI_HOME/docs/.pins.json, `{rev, ids}` with the pinned ids in the order they were pinned (the
 * first pinned on top). Kept apart from the documents, so a new version of an id (`dori doc add`) keeps its pin; a pin
 * whose document is gone is left out of the list and dropped at the next change. `rev` counts the changes: a change
 * made against another one is refused, so two pages cannot undo each other's pins unseen.
 */
export type Pins = { rev: number; ids: string[] };
export type PinRefusal = { status: 404 | 409; why: string };

const file = (home: string): string => join(home, "docs", ".pins.json");

export function readPins(home: string): Pins {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file(home), "utf8"));
  } catch {
    return { rev: 0, ids: [] };
  }
  const { rev, ids } = (raw ?? {}) as Record<string, unknown>;
  if (typeof rev !== "number" || !Number.isInteger(rev) || !Array.isArray(ids)) return { rev: 0, ids: [] };
  return { rev, ids: ids.filter((x): x is string => typeof x === "string" && isDocId(x)) };
}

/** Pins (`on`) or unpins the document as of `rev`; a new pin goes under the others, a pinned one keeps its place. */
export function setPin(home: string, id: string, on: boolean, rev: number): Pins | PinRefusal {
  const was = readPins(home);
  if (rev !== was.rev) return { status: 409, why: "the pins changed on another page: reload the board" };
  if (on && !readDoc(home, id)) return { status: 404, why: "no such document" };
  const ids = was.ids.filter((x) => (on || x !== id) && readDoc(home, x) !== null);
  if (on && !ids.includes(id)) ids.push(id);
  const next = { rev: was.rev + 1, ids };
  mkdirSync(join(home, "docs"), { recursive: true });
  writeFileSync(`${file(home)}.tmp`, JSON.stringify(next));
  renameSync(`${file(home)}.tmp`, file(home));
  return next;
}

/** The list with its pinned documents first, in pin order and marked `pinned`; the others keep their order. */
export function pinnedFirst<T extends { id: string }>(list: T[], ids: string[]): (T & { pinned?: true })[] {
  const by = new Map(list.map((d) => [d.id, d]));
  const top = ids.flatMap((id) => {
    const d = by.get(id);
    return d ? [{ ...d, pinned: true as const }] : [];
  });
  const pinned = new Set(ids);
  return [...top, ...list.filter((d) => !pinned.has(d.id))];
}
