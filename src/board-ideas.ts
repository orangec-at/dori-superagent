import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bodyPost, type IdeaBody, readBody } from "./board-idea-body.ts";
import { blocksMarkdown } from "./board-idea-blocks.ts";

export { IDEA_BODY_MAX } from "./board-idea-body.ts";
import { addDoc, readDoc } from "./docs.ts";

/**
 * DORI_HOME/ideas/board.json, the 아이디어 tab: one card per thought, in one of four columns. A quick memo lands in
 * 보류함 (key `seed`, so older boards need no migration) and rests HOLD_DAYS before it is taken out with an optional
 * 끝 기준 (`goal`) and 날짜 (`due`); taking it out early is warned about, never refused. A card is moved along by hand, edited in place, and from 쓸 준비 handed to the 문서 tab as a document.
 * Every write reads, changes and replaces the whole file in one synchronous step, so two writes never interleave.
 */
export const COLUMNS = [
  ["seed", "보류함"],
  ["draft", "다듬는 중"],
  ["ready", "쓸 준비"],
  ["kept", "보관"],
] as const;
export type Column = (typeof COLUMNS)[number][0];
export type Idea = {
  id: string;
  title: string;
  note: string;
  tags: string[];
  col: Column;
  /** When it was jotted down; `savedAt` is its last change, the version an edit names. */
  at: string;
  savedAt: string;
  /** What finishing it means and by when (YYYY-MM-DD), written when it leaves 보류함. */
  goal?: string;
  due?: string;
  /** The 문서 tab id it was handed over as. */
  doc?: string;
  /** A 짭노션 (self-hosted AFFiNE) page pasted before the modal editor; kept and shown read-only, no longer set. */
  affine?: string;
  /** Only on the card a page opens: what its modal editor starts from (never written to board.json). */
  body?: IdeaBody;
};

type Out = {
  reject: (code: string, why: string, status: number) => Response;
  log: (line: string) => void;
  headers: Record<string, string>;
};

const TITLE_MAX = 120;
/** A form body is at most 8 KiB and a Korean character travels as 9; this keeps a full note under it. */
const NOTE_MAX = 800;
const TAGS_MAX = 8;
const CARDS_MAX = 500;
const ID = /^[0-9a-f]{8}$/;
/** Only a 짭노션 address is kept, so the card's old link never leads anywhere else. */
const AFFINE = "https://fedora.tail7da0ac.ts.net:8452/";
const AFFINE_MAX = 300;
const affineOk = (v: string): boolean =>
  v.startsWith(AFFINE) && v.length <= AFFINE_MAX && URL.canParse(v) && !/[\s"'<>]/.test(v);
const TAG = /^[\p{L}\p{N}_-]{1,20}$/u;
const KST = 9 * 3_600_000;
const HOLD_DAYS = 7;
const DUE = /^\d{4}-\d{2}-\d{2}$/;
/** The KST day (YYYY-MM-DD) of an instant. */
export const kstDay = (ms: number): string => new Date(ms + KST).toISOString().slice(0, 10);
/** The KST day a card jotted at `at` may leave 보류함. */
export const holdUntil = (at: string): string => kstDay(Date.parse(at) + HOLD_DAYS * 86_400_000);
const COLS = new Set<string>(COLUMNS.map(([c]) => c));

const path = (home: string): string => join(home, "ideas", "board.json");
const str = (v: unknown): v is string => typeof v === "string";

function ideaOf(v: unknown): Idea | null {
  if (typeof v !== "object" || v === null) return null;
  const { id, title, note, tags, col, at, savedAt, goal, due, doc, affine } = v as Record<string, unknown>;
  if (!str(id) || !ID.test(id) || !str(title) || !str(note) || !str(col) || !COLS.has(col)) return null;
  if (!str(at) || Number.isNaN(Date.parse(at)) || !str(savedAt) || !Array.isArray(tags) || !tags.every(str))
    return null;
  return {
    id,
    title,
    note,
    tags,
    col: col as Column,
    at,
    savedAt,
    ...(str(goal) ? { goal } : {}),
    ...(str(due) && DUE.test(due) ? { due } : {}),
    ...(str(doc) ? { doc } : {}),
    ...(str(affine) && affineOk(affine) ? { affine } : {}),
  };
}

/** The cards, the newest first; a card of another shape is left out, a missing or broken file is an empty board. */
export function readIdeas(home: string): Idea[] {
  try {
    const raw: unknown = JSON.parse(readFileSync(path(home), "utf8"));
    const cards = (raw as { cards?: unknown }).cards;
    return Array.isArray(cards) ? cards.flatMap((c) => ideaOf(c) ?? []) : [];
  } catch {
    return [];
  }
}

function writeIdeas(home: string, cards: Idea[]): void {
  mkdirSync(join(home, "ideas"), { recursive: true });
  writeFileSync(`${path(home)}.tmp`, JSON.stringify({ cards }, null, 1));
  renameSync(`${path(home)}.tmp`, path(home));
}

/** `#글감 #X` or `글감, X`: the distinct tags, the `#` dropped; null when one is not a tag or there are too many. */
export function tagsOf(text: string): string[] | null {
  const tags = [...new Set(text.split(/[\s,]+/).flatMap((t) => (t.replace(/^#/, "") ? [t.replace(/^#/, "")] : [])))];
  return tags.length <= TAGS_MAX && tags.every((t) => TAG.test(t)) ? tags : null;
}

const oneLine = (v: string): string => v.replace(/\s+/g, " ").trim();

/** The document a card becomes: its editor body (else its old note) under its title, its tags last. */
const docText = (c: Idea, body: string): string =>
  `# ${c.title}\n\n${body.trim() || "(메모 없음)"}\n${c.tags.length ? `\n${c.tags.map((t) => `#${t}`).join(" ")}\n` : ""}`;

/**
 * POST /ideas, reached only after the board's writer, origin and CSRF checks passed (the same as /sheets).
 * `add` jots a quick memo into 보류함 (its `#words` become tags); `move` puts a card in another column, taking a
 * 끝 기준 `goal` and 날짜 `due` when it leaves 보류함; `edit` rewrites
 * the title, tags and (when sent) note while `v` is still the card's version, else 409; `body` saves the modal editor's
 * blocks (board-idea-body.ts); `todoc` hands a 쓸 준비 card to the 문서 tab, under X와 글쓰기 (the board collects things to
 * write) unless the document it became before was filed elsewhere.
 */
export function ideasPost(home: string, now: number, form: URLSearchParams, o: Out): Response {
  const action = form.get("action") ?? "";
  const savedAt = new Date(now).toISOString();
  const cards = readIdeas(home);
  const back = (id: string | null): Response =>
    new Response(null, {
      status: 303,
      headers: { location: `/?tab=ideas${id ? `&d=${id}` : ""}`, ...o.headers },
    });
  if (action === "add") {
    const text = oneLine(form.get("text") ?? "");
    const words = text.split(" ");
    const tags = tagsOf(words.filter((w) => w.startsWith("#")).join(" "));
    const title = words.filter((w) => !w.startsWith("#")).join(" ");
    if (!title) return o.reject("text", "write the idea first", 400);
    if (title.length > TITLE_MAX) return o.reject("length", `title longer than ${TITLE_MAX} characters`, 413);
    if (!tags) return o.reject("tags", `at most ${TAGS_MAX} tags of letters, digits, _ or -`, 400);
    if (cards.length >= CARDS_MAX) return o.reject("full", `the board holds at most ${CARDS_MAX} cards`, 409);
    const id = randomBytes(4).toString("hex");
    writeIdeas(home, [{ id, title, note: "", tags, col: "seed", at: savedAt, savedAt }, ...cards]);
    o.log(`BOARD_IDEA add ${id}`);
    return back(null);
  }
  const id = form.get("id") ?? "";
  const card = cards.find((c) => c.id === id);
  if (!card) return o.reject("idea", "unknown idea", 404);
  if (action === "body") return bodyPost(home, now, id, form, o);
  const put = (next: Idea): void =>
    writeIdeas(
      home,
      cards.map((c) => (c.id === id ? next : c)),
    );
  if (action === "move") {
    const col = form.get("col") ?? "";
    if (!COLS.has(col)) return o.reject("col", "unknown column", 400);
    const goal = oneLine(form.get("goal") ?? "");
    const due = form.get("due") ?? "";
    if (goal.length > TITLE_MAX) return o.reject("length", `끝 기준 longer than ${TITLE_MAX} characters`, 413);
    if (due && !(DUE.test(due) && !Number.isNaN(Date.parse(due)) && new Date(due).toISOString().startsWith(due)))
      return o.reject("due", "날짜 must be YYYY-MM-DD", 400);
    const { goal: _goal, due: _due, ...rest } = card;
    const kept =
      card.col === "seed" && col !== "seed" ? { ...rest, ...(goal ? { goal } : {}), ...(due ? { due } : {}) } : card;
    put({ ...kept, col: col as Column, savedAt });
    o.log(`BOARD_IDEA move ${id} ${col}`);
    return back(id);
  }
  if (action === "edit") {
    if (form.get("v") !== card.savedAt)
      return o.reject("rev", "conflict: this idea changed since this page opened, reload it", 409);
    const title = oneLine(form.get("title") ?? "");
    const note = (form.get("note") ?? card.note).replace(/\r\n/g, "\n").trim();
    const tags = tagsOf(form.get("tags") ?? "");
    if (!title) return o.reject("title", "the title must not be empty", 400);
    if (title.length > TITLE_MAX || note.length > NOTE_MAX) return o.reject("length", "idea too long", 413);
    if (!tags) return o.reject("tags", `at most ${TAGS_MAX} tags of letters, digits, _ or -`, 400);
    put({ ...card, title, note, tags, savedAt });
    o.log(`BOARD_IDEA edit ${id}`);
    return back(id);
  }
  if (action !== "todoc") return o.reject("action", "unknown ideas action", 400);
  if (card.col !== "ready") return o.reject("col", "only a 쓸 준비 idea becomes a document", 409);
  const doc = `${new Date(Date.parse(card.at) + KST).toISOString().slice(0, 10)}-idea-${id}`;
  const saved = readBody(home, id);
  addDoc(
    home,
    docText(card, saved ? blocksMarkdown(saved.blocks) : card.note),
    {
      name: `${doc}.md`,
      id: doc,
      title: card.title,
      project: "아이디어",
      areas: readDoc(home, doc)?.areas ?? ["x"],
    },
    now,
  );
  put({ ...card, doc, savedAt });
  o.log(`BOARD_IDEA todoc ${id} ${doc}`);
  return new Response(null, { status: 303, headers: { location: `/?tab=docs&d=${doc}`, ...o.headers } });
}
