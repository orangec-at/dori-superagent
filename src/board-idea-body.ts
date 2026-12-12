import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Block, cleanBlock } from "./board-idea-blocks.ts";

/**
 * DORI_HOME/ideas/<id>.json, the body of one 아이디어 card: the Editor.js blocks its modal editor saved, `rev` counting
 * the saves. A save names the rev its page opened and is refused with 409 while the file holds another, the same way a
 * sheet is (board-sheets.ts), so two open pages never overwrite each other.
 */
export type IdeaBody = { rev: number; savedAt: string; blocks: Block[]; sid?: string };
/** The id a page's saves carry until one is answered (web/idea-editor.ts). */
const SID = /^[0-9a-f-]{36}$/;
const BLOCKS_MAX = 1000;
/** A form body carrying the blocks: urlencoded Korean travels as 9 bytes a character, so this is ~50k characters. */
export const IDEA_BODY_MAX = 512 * 1024;

const file = (home: string, id: string): string => join(home, "ideas", `${id}.json`);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Every block cleaned (board-idea-blocks.ts); null when one is not a block the editor makes. */
function blocksOf(v: unknown): Block[] | null {
  if (!Array.isArray(v) || v.length > BLOCKS_MAX) return null;
  const blocks = v.map(cleanBlock);
  return blocks.every((b) => b !== null) ? (blocks as Block[]) : null;
}

/** The saved body, or null when the card has none yet (or the file is not a body). */
export function readBody(home: string, id: string): IdeaBody | null {
  try {
    const v: unknown = JSON.parse(readFileSync(file(home, id), "utf8"));
    if (!isObject(v) || !Number.isSafeInteger(v["rev"]) || typeof v["savedAt"] !== "string") return null;
    const blocks = blocksOf(v["blocks"]);
    const sid = typeof v["sid"] === "string" ? { sid: v["sid"] } : {};
    return blocks && { rev: v["rev"] as number, savedAt: v["savedAt"], blocks, ...sid };
  } catch {
    return null;
  }
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** What the editor opens: the saved blocks, else the card's old note as one paragraph (the note itself stays as it is). */
export function openingBody(home: string, id: string, note: string): IdeaBody {
  const saved = readBody(home, id);
  if (saved) return saved;
  const text = esc(note.trim()).replace(/\n/g, "<br>");
  return { rev: 0, savedAt: "", blocks: text ? [{ type: "paragraph", data: { text } }] : [] };
}

type Out = { reject: (code: string, why: string, status: number) => Response; log: (line: string) => void };

/** `action=body`: writes `blocks` (JSON) when `rev` is the file's rev and answers the new one as JSON, else 409. */
export function bodyPost(
  home: string,
  now: number,
  id: string,
  form: URLSearchParams,
  o: Out & { headers: Record<string, string> },
): Response {
  const saved = readBody(home, id);
  const was = saved?.rev ?? 0;
  const sid = form.get("sid") ?? "";
  // The page's own last save, sent again because its answer was lost: it continues from that save.
  const ours = SID.test(sid) && saved?.sid === sid && form.get("rev") === String(was - 1);
  if (form.get("rev") !== String(was) && !ours)
    return o.reject("rev", "conflict: this idea was saved elsewhere since this page opened, reload it", 409);
  let blocks: Block[] | null = null;
  try {
    blocks = blocksOf(JSON.parse(form.get("blocks") ?? ""));
  } catch {}
  if (!blocks) return o.reject("blocks", "blocks must be a list of known editor blocks", 400);
  const body: IdeaBody = {
    rev: was + 1,
    savedAt: new Date(now).toISOString(),
    blocks,
    ...(SID.test(sid) ? { sid } : {}),
  };
  mkdirSync(join(home, "ideas"), { recursive: true });
  writeFileSync(`${file(home, id)}.tmp`, JSON.stringify(body));
  renameSync(`${file(home, id)}.tmp`, file(home, id));
  o.log(`BOARD_IDEA body ${id} rev=${body.rev} blocks=${blocks.length}`);
  return Response.json({ rev: body.rev, savedAt: body.savedAt }, { headers: o.headers });
}
