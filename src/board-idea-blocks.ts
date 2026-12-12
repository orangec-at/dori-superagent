/**
 * The Editor.js blocks an 아이디어 card's body holds: each one rebuilt field by field from what a save sent (anything
 * else in it dropped), its inline HTML cut down to b, i, br and http(s) links, and the whole body turned into Markdown
 * when the card is handed to the 문서 tab.
 */
export type Block = { type: string; data: Record<string, unknown> };
type Item = { content: string; meta: { checked?: boolean }; items: Item[] };

const TEXT_MAX = 20_000;
/** The numbering an ordered list of @editorjs/list v2 may use. */
const COUNTERS = new Set(["numeric", "lower-roman", "upper-roman", "lower-alpha", "upper-alpha"]);
const DEPTH_MAX = 5;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.length <= TEXT_MAX ? v : null);

/** An allowed tag (its attributes still to be cut), or any other `<`, which is escaped. */
const TAG = /<(\/?)(b|i|br|a)(\s[^<>]*)?>|</gi;
const HREF = /\bhref\s*=\s*"(https?:\/\/[^"<>\s]+)"/i;

/**
 * Inline HTML with only <b>, <i>, <br> and <a href="http(s)…"> left as tags, every attribute but that href dropped;
 * every other `<` becomes `&lt;`, so no other tag (whatever its name) can be rebuilt from what is left.
 */
export function inline(html: string): string {
  return html.replace(TAG, (_, slash: string | undefined, name: string | undefined, attrs: string | undefined) => {
    if (!name) return "&lt;";
    const n = name.toLowerCase();
    if (n === "b" || n === "i") return `<${slash}${n}>`;
    if (n === "br") return slash ? "" : "<br>";
    if (slash) return "</a>";
    const href = HREF.exec(attrs ?? "")?.[1];
    return href ? `<a href="${href}">` : "<a>";
  });
}

function itemsOf(v: unknown, depth: number): Item[] | null {
  if (!Array.isArray(v) || depth > DEPTH_MAX) return null;
  const out: Item[] = [];
  for (const it of v) {
    if (!isObject(it)) return null;
    const content = str(it["content"]);
    const items = itemsOf(it["items"] ?? [], depth + 1);
    if (content === null || !items) return null;
    const checked = isObject(it["meta"]) && it["meta"]["checked"] === true;
    out.push({ content: inline(content), meta: checked ? { checked } : {}, items });
  }
  return out;
}

/** The block rebuilt from only the fields its type has, or null when it is not one the editor makes. */
export function cleanBlock(b: unknown): Block | null {
  if (!isObject(b) || !isObject(b["data"])) return null;
  const d = b["data"];
  const text = str(d["text"]);
  switch (b["type"]) {
    case "paragraph":
      return text === null ? null : { type: "paragraph", data: { text: inline(text) } };
    case "header":
      return text === null || (d["level"] !== 2 && d["level"] !== 3)
        ? null
        : { type: "header", data: { text: inline(text), level: d["level"] } };
    case "quote": {
      const caption = str(d["caption"] ?? "");
      return text === null || caption === null
        ? null
        : { type: "quote", data: { text: inline(text), caption: inline(caption), alignment: "left" } };
    }
    case "code": {
      const code = str(d["code"]);
      return code === null ? null : { type: "code", data: { code } };
    }
    case "delimiter":
      return { type: "delimiter", data: {} };
    case "list": {
      const style = d["style"];
      const items = itemsOf(d["items"], 0);
      if (!items || (style !== "unordered" && style !== "ordered" && style !== "checklist")) return null;
      const m = isObject(d["meta"]) ? d["meta"] : {};
      const start = Number.isSafeInteger(m["start"]) && (m["start"] as number) > 0 ? { start: m["start"] } : {};
      const counter = COUNTERS.has(String(m["counterType"])) ? { counterType: m["counterType"] } : {};
      return { type: "list", data: { style, meta: style === "ordered" ? { ...start, ...counter } : {}, items } };
    }
    default:
      return null;
  }
}

const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&nbsp;": " " };

/** Cleaned inline HTML as Markdown: bold, italic, links and line breaks kept, the entities read back. */
const md = (html: string): string =>
  html
    .replace(/<br>/g, "\n")
    .replace(/<\/?b>/g, "**")
    .replace(/<\/?i>/g, "*")
    .replace(/<a href="([^"]+)">([\s\S]*?)<\/a>/g, "[$2]($1)")
    .replace(/<\/?a>/g, "")
    .replace(/&(lt|gt|amp|quot|nbsp);/g, (e) => ENTITIES[e] ?? e);

function listMd(items: Item[], style: string, indent: string): string[] {
  return items.flatMap((it, i) => {
    const mark = style === "ordered" ? `${i + 1}.` : style === "checklist" ? `- [${it.meta.checked ? "x" : " "}]` : "-";
    return [`${indent}${mark} ${md(it.content)}`, ...listMd(it.items, style, `${indent}  `)];
  });
}

/** The body as Markdown, one paragraph per block, for the document a card is handed over as. */
export function blocksMarkdown(blocks: Block[]): string {
  return blocks
    .map((b) => {
      const d = b.data;
      const text = String(d["text"] ?? "");
      if (b.type === "header") return `${d["level"] === 3 ? "###" : "##"} ${md(text)}`;
      if (b.type === "list") return listMd(d["items"] as Item[], String(d["style"]), "").join("\n");
      const caption = String(d["caption"] ?? "");
      if (b.type === "quote") return `> ${md(text).replace(/\n/g, "\n> ")}${caption ? `\n>\n> — ${md(caption)}` : ""}`;
      if (b.type === "code") return `\`\`\`\n${String(d["code"])}\n\`\`\``;
      if (b.type === "delimiter") return "---";
      return md(text);
    })
    .join("\n\n");
}
