/**
 * The 아이디어 card's modal block editor (bun run build:ideas → assets/board/idea-editor.js, no CDN). It opens the
 * dialog the board rendered for `?tab=ideas&d=<id>` as a modal, starts Editor.js from the blocks in #ixe-blocks, and
 * saves them to POST /ideas (action=body) a moment after each change and again when the modal closes, naming the rev it
 * opened: the board refuses an older rev with 409, and the editor then stops saving and says to reload.
 */
import Code from "@editorjs/code";
import Delimiter from "@editorjs/delimiter";
import EditorJS, { type OutputBlockData, type ToolConstructable } from "@editorjs/editorjs";
import Header from "@editorjs/header";
import List from "@editorjs/list";
import Quote from "@editorjs/quote";

const SAVE_AFTER_MS = 800;
const RETRY_MS = 5000;

const dialog = document.querySelector<HTMLDialogElement>("dialog.ixe");
const holder = document.getElementById("ixe");
const close = document.querySelector<HTMLAnchorElement>(".ixx");
const status = document.querySelector<HTMLElement>(".ixs");

if (dialog && holder && close && status) {
  const { id = "", csrf = "" } = holder.dataset;
  let rev = Number(holder.dataset["rev"] ?? "0");
  const blocks = JSON.parse(document.getElementById("ixe-blocks")?.textContent ?? "[]") as OutputBlockData[];
  dialog.close();
  dialog.showModal();
  let dirty = false;
  let stopped = false;
  let saving: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const say = (text: string): void => {
    status.textContent = text;
  };

  const editor = new EditorJS({
    holder,
    data: { blocks },
    readOnly: csrf === "",
    placeholder: "+ 를 눌러 제목·목록·체크리스트·인용·코드를 넣어요",
    tools: {
      header: { class: Header as unknown as ToolConstructable, config: { levels: [2, 3], defaultLevel: 2 } },
      list: { class: List as unknown as ToolConstructable, inlineToolbar: true },
      quote: Quote as unknown as ToolConstructable,
      code: Code as unknown as ToolConstructable,
      delimiter: Delimiter as unknown as ToolConstructable,
    },
    onChange: () => {
      dirty = true;
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(() => void save(), SAVE_AFTER_MS);
    },
  });

  async function send(): Promise<void> {
    dirty = false;
    say("저장 중…");
    const out = await editor.save();
    const body = new URLSearchParams({
      csrf,
      action: "body",
      id,
      rev: String(rev),
      blocks: JSON.stringify(out.blocks),
    });
    const res = await fetch("/ideas", { method: "POST", body, cache: "no-store" }).catch(() => null);
    if (res?.ok) {
      rev = ((await res.json()) as { rev: number }).rev;
      say("저장됨");
    } else if (res?.status === 409) {
      stopped = true;
      say("다른 곳에서 고쳐졌어요 — 새로고침하세요");
    } else {
      dirty = true;
      say("저장 못 함 — 잠시 뒤 다시 시도해요");
      clearTimeout(timer);
      timer = setTimeout(() => void save(), RETRY_MS);
    }
  }

  /** One save at a time; a change during a save is saved after it. */
  async function save(): Promise<void> {
    if (stopped || csrf === "") return;
    while (saving) await saving;
    if (!dirty) return;
    saving = send().finally(() => {
      saving = null;
    });
    await saving;
  }

  /** After a 409, edits made since cannot be saved: closing asks first instead of dropping them silently. */
  const leave = async (): Promise<void> => {
    clearTimeout(timer);
    await save();
    if (stopped && dirty && !confirm("충돌 뒤에 쓴 내용은 저장되지 않았어요. 그래도 닫을까요?")) return;
    dirty = false;
    location.href = close.href;
  };
  close.addEventListener("click", (e) => {
    e.preventDefault();
    void leave();
  });
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    void leave();
  });
  addEventListener("beforeunload", (e) => {
    if (dirty || saving) e.preventDefault();
  });
}
