import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDocId, readDoc } from "./docs.ts";

/**
 * The 문서 tab's pins: DORI_HOME/docs/.pins.json, `{rev, ids}` with the pinned ids in the order they were pinned (the
 * first pinned on top). Kept apart from the documents, so a new version of an id (`dori doc add`) keeps its pin; a pin
 * whose document is gone is left out of the list. A change never drops it: `dori doc add` has the old version moved
 * away for a moment before the new one lands, and a pin read then must not be lost. `rev` counts the changes: a change
 * made against another one is refused, so two pages cannot undo each other's pins unseen. A file that cannot be read
 * (not JSON, another shape, a read error other than its absence) is never taken for "no pins": no change is written over it.
 */
export type Pins = { rev: number; ids: string[] };
/** 404 no such document, 409 pins changed since `rev`, 423 a pins file that cannot be read (no 5xx: Cloudflare would replace it). */
export type PinRefusal = { status: 404 | 409 | 423; code: "missing" | "stale" | "unreadable"; why: string };

const file = (home: string): string => join(home, "docs", ".pins.json");

/** The pins, `{rev: 0, ids: []}` when there is no file yet, null when the file cannot be read. */
export function readPins(home: string): Pins | null {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file(home), "utf8"));
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? { rev: 0, ids: [] } : null;
  }
  const { rev, ids } = (raw ?? {}) as Record<string, unknown>;
  if (typeof rev !== "number" || !Number.isInteger(rev) || !Array.isArray(ids)) return null;
  return { rev, ids: ids.filter((x): x is string => typeof x === "string" && isDocId(x)) };
}

/** Pins (`on`) or unpins the document as of `rev`; a new pin goes under the others, a pinned one keeps its place. */
export function setPin(home: string, id: string, on: boolean, rev: number): Pins | PinRefusal {
  const was = readPins(home);
  if (!was) return { status: 423, code: "unreadable", why: "docs/.pins.json cannot be read: fix or remove it" };
  if (rev !== was.rev) return { status: 409, code: "stale", why: "the pins changed on another page: reload the board" };
  if (on && !readDoc(home, id)) return { status: 404, code: "missing", why: "no such document" };
  const ids = was.ids.filter((x) => on || x !== id);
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
