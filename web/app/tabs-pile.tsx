import { type FormEvent, type MouseEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { failed, go, Html, Split, useJson, useSearch, useWide } from "./lib.tsx";
import { appHref } from "./nav.ts";
import { follow, say } from "./tabs-talk.tsx";

/**
 * The 쌓인 일 tabs 백로그, 쿠파스 and 계획: the old tab's own HTML from the server (board-backlog-html.ts,
 * board-coupas-html.ts, board-plan-html.ts), its forms sending through POST /api/v1/coupas and /api/v1/plan (the same
 * checks as /coupas and /plan, answered `{result}`) as board.js and plan.js send them on the old board.
 */

type Drawn = { list: string; pane: string };
type Answer = { result: string; card?: string | null; row?: string; gone?: boolean; note: string; bad: boolean };

/** Why a send did not go, as board.js says it. */
async function refused(r: Response | null): Promise<string> {
  if (!r) return "연결이 끊겨 보내지 못했어요. 다시 눌러 주세요.";
  if (r.status === 403) return "보내지 못했어요: 허용된 계정·기기가 아니거나 화면이 오래됐어요. 새로 불러와 주세요.";
  return `보내지 못했어요 (${r.status} ${(await r.text().catch(() => "")).trim()}). 다시 눌러 주세요.`;
}

const bodyOf = (f: HTMLFormElement, by: Element | null): URLSearchParams => {
  const body = new URLSearchParams(new FormData(f) as unknown as Record<string, string>);
  if (by instanceof HTMLButtonElement && by.name) body.append(by.name, by.value);
  return body;
};

/** The 백로그 tab: each project's open items, a pending decision marked as the operator's turn. */
export function BacklogTab(): ReactNode {
  const got = useJson<{ list: string }>("/api/v1/backlog");
  if (!got || !("data" in got)) return failed(got);
  return <Html s={got.data.list} className="pad drawn talk" />;
}

const COPIES = "article.cpc, div.cpbr";

/** A copy button copies its card's text box; where the clipboard is refused the box is selected for a long press. */
async function copy(e: MouseEvent): Promise<void> {
  const b = (e.target as Element).closest<HTMLButtonElement>("button[data-copy]");
  const text = b?.closest(".cpf")?.querySelector("textarea");
  const tip = b?.parentElement?.querySelector<HTMLElement>(".cpok");
  if (!b || !text || !tip) return;
  let ok = false;
  try {
    await navigator.clipboard.writeText(text.value);
    ok = true;
  } catch {
    text.focus();
    text.select();
    ok = document.execCommand("copy");
  }
  const w = b.querySelector<HTMLElement>(".cpw");
  const turn = (on: boolean): void => {
    if (w?.firstElementChild instanceof HTMLElement)
      w.style.transform = `translateY(${on ? -w.firstElementChild.offsetHeight : 0}px)`;
  };
  tip.textContent = ok ? "복사했어요" : "선택했어요. 길게 눌러 복사해 주세요";
  tip.hidden = false;
  turn(ok);
  setTimeout(() => {
    tip.hidden = true;
    turn(false);
  }, 1500);
}

/**
 * [올림] or its undo: every copy of that post (its card, its upload-table line) becomes its new state with the notice; a
 * refusal or no network says so on the card and it can be pressed again.
 */
async function mark(e: FormEvent, root: HTMLElement | null): Promise<void> {
  const f = e.target as HTMLFormElement;
  if (f.getAttribute("action") !== "/coupas") return;
  e.preventDefault();
  const card = f.closest<HTMLElement>(COPIES) ?? f;
  const body = bodyOf(f, (e.nativeEvent as SubmitEvent).submitter);
  const set = f.querySelector("fieldset");
  if (set) set.disabled = true;
  const r = await fetch("/api/v1/coupas", { method: "POST", body, cache: "no-store" }).catch(() => null);
  const j = r?.ok ? ((await r.json().catch(() => null)) as Answer | null) : null;
  if (set) set.disabled = false;
  if (!j) return say(card, r?.ok ? "답을 읽지 못했어요. 새로 불러와 주세요." : await refused(r), true);
  for (const old of root?.querySelectorAll<HTMLElement>(COPIES) ?? []) {
    if (old.dataset["post"] !== card.dataset["post"]) continue;
    let next: Element | null = old;
    if (j.card) {
      const t = document.createElement("template");
      t.innerHTML = j.row && old.matches("div.cpbr") ? j.row : j.card;
      next = t.content.firstElementChild;
      if (next && old.id) next.id = old.id;
      if (next) old.replaceWith(next);
    } else for (const x of old.querySelectorAll("form")) x.remove();
    if (old === card && next) say(next, j.note, j.bad);
  }
}

/** The 쿠파스 tab: the cards by day on a phone, the wide pane on a fold, both side by side on a desktop. */
export function CoupasTab({ wide }: { wide: boolean }): ReactNode {
  const got = useJson<Drawn>("/api/v1/coupas");
  const phone = !useWide("(min-width: 768px)");
  const root = useRef<HTMLDivElement>(null);
  if (!got || !("data" in got)) return failed(got);
  const on = {
    ref: root,
    onClick: (e: MouseEvent) => void copy(e),
    onSubmit: (e: FormEvent) => void mark(e, root.current),
  };
  if (!wide)
    return (
      <div className="pad drawn talk" {...on}>
        <Html s={phone ? got.data.list : got.data.pane} />
      </div>
    );
  return (
    <Split className="drawn talk" {...on} side={<Html s={got.data.list} className="side" />}>
      <Html s={got.data.pane} className="reader pad" />
    </Split>
  );
}

/**
 * The 아이디어 tab: the quick memo and tag chips (`p`) beside the four columns. A chip stays here; a card opens its
 * editor on the old board (`/?tab=ideas&d=`), whose auto-save, 409 and leaving guard are not moved yet (3-7). The memo
 * goes as one POST /api/v1/ideas and the columns reload.
 */
export function IdeasTab({ wide }: { wide: boolean }): ReactNode {
  const search = useSearch();
  const [n, setN] = useState(0);
  const got = useJson<Drawn>(`/api/v1/ideas${search}`, 0, n);
  const busy = useRef(false);
  async function add(e: FormEvent): Promise<void> {
    const f = e.target as HTMLFormElement;
    if (f.getAttribute("action") !== "/ideas") return;
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    const body = bodyOf(f, null);
    const r = await fetch("/api/v1/ideas", { method: "POST", body, cache: "no-store" }).catch(() => null);
    busy.current = false;
    if (!r?.ok) return say(f, await refused(r), true);
    f.reset();
    setN((x) => x + 1);
  }
  if (!got || !("data" in got)) return failed(got);
  if (wide)
    return (
      <Split
        className="drawn talk"
        onClick={follow}
        onSubmit={(e) => void add(e)}
        side={<Html s={got.data.list} className="side" />}
      >
        <Html s={got.data.pane} className="reader pad" />
      </Split>
    );
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links and forms inside
    <div className="pad drawn talk" onClick={follow} onSubmit={(e) => void add(e)}>
      <Html s={got.data.list} />
      <Html s={got.data.pane} />
    </div>
  );
}

/** The 시트 tab: the sheets; a sheet and [새 시트] open the old editor (`/?tab=sheets&s=`) until it moves (3-7). */
export function SheetsTab(): ReactNode {
  const got = useJson<{ list: string }>("/api/v1/sheets");
  if (!got || !("data" in got)) return failed(got);
  return <Html s={got.data.list} className="pad drawn talk" />;
}

/** Where a 계획 send leaves the page, as /plan's redirect does: week `w`, no project open. */
const weekPath = (w: string | null): string => appHref(`/?tab=plan${w && w !== "0" ? `&p=${w}` : ""}`) ?? "";

/** plan.js's drag (a phone holds a name first, a mouse drags at once) and week swipe, on this tab's table. */
function useDrag(root: HTMLElement | null, move: (id: string, to: number, w: string) => void, drawn: unknown): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `drawn` is a new table to bind each time the plan reloads
  useEffect(() => {
    const table = root?.querySelector<HTMLElement>(".plt");
    if (!table?.dataset["csrf"]) return;
    const rows = (): HTMLElement[] => [...table.querySelectorAll<HTMLElement>("tr[data-id]")];
    let drag: { tr: HTMLElement; from: number } | null = null;
    let timer = 0;
    let start: { x: number; y: number } | null = null;
    const over = (y: number): void => {
      const list = rows();
      const to = list.findIndex((r) => y < r.getBoundingClientRect().top + r.getBoundingClientRect().height / 2);
      const at = list[to < 0 ? list.length - 1 : to];
      if (drag && at && at !== drag.tr)
        at.parentNode?.insertBefore(drag.tr, list.indexOf(drag.tr) < list.indexOf(at) ? at.nextSibling : at);
    };
    const end = (): void => {
      clearTimeout(timer);
      if (!drag) return;
      const { tr, from } = drag;
      drag = null;
      tr.classList.remove("drag");
      const to = rows().indexOf(tr);
      if (to !== from) move(tr.dataset["id"] ?? "", to, table.dataset["w"] ?? "0");
    };
    const down = (e: PointerEvent): void => {
      const name = (e.target as Element).closest("td.n");
      const tr = name?.parentElement;
      if (!tr?.dataset["id"] || (e.target as Element).closest(".pud")) return;
      const begin = (): void => {
        drag = { tr, from: rows().indexOf(tr) };
        tr.classList.add("drag");
        navigator.vibrate?.(20);
      };
      if (e.pointerType !== "mouse") {
        timer = window.setTimeout(begin, 450);
        return;
      }
      const y0 = e.clientY;
      const m = (p: PointerEvent): void => {
        if (!drag && Math.abs(p.clientY - y0) > 6) begin();
        if (drag) over(p.clientY);
      };
      const up = (): void => {
        removeEventListener("pointermove", m);
        removeEventListener("pointerup", up);
        end();
      };
      addEventListener("pointermove", m);
      addEventListener("pointerup", up);
    };
    const tStart = (e: TouchEvent): void => {
      start = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY };
    };
    const tMove = (e: TouchEvent): void => {
      const t = e.touches[0]!;
      if (drag) {
        e.preventDefault();
        over(t.clientY);
      } else if (start && Math.hypot(t.clientX - start.x, t.clientY - start.y) > 8) clearTimeout(timer);
    };
    const tEnd = (e: TouchEvent): void => {
      if (drag) {
        end();
        return;
      }
      clearTimeout(timer);
      if (!start) return;
      const dx = e.changedTouches[0]!.clientX - start.x;
      const dy = e.changedTouches[0]!.clientY - start.y;
      start = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2) return;
      const href = root?.querySelector(`.plh a[data-swipe="${dx < 0 ? "next" : "prev"}"]`)?.getAttribute("href");
      const to = href ? appHref(href) : null;
      if (to) go(to);
    };
    const quiet = (e: Event): void => e.preventDefault();
    table.addEventListener("pointerdown", down);
    table.addEventListener("dragstart", quiet);
    table.addEventListener("contextmenu", quiet);
    table.addEventListener("touchstart", tStart, { passive: true });
    table.addEventListener("touchmove", tMove, { passive: false });
    table.addEventListener("touchend", tEnd);
    table.addEventListener("touchcancel", end);
    return () => {
      clearTimeout(timer);
      table.removeEventListener("pointerdown", down);
      table.removeEventListener("dragstart", quiet);
      table.removeEventListener("contextmenu", quiet);
      table.removeEventListener("touchstart", tStart);
      table.removeEventListener("touchmove", tMove);
      table.removeEventListener("touchend", tEnd);
      table.removeEventListener("touchcancel", end);
    };
  }, [root, move, drawn]);
}

/**
 * The 계획 tab: the add line over the week's blocks (`p`), the open project's editor (`d`). Every send (add, a block's
 * step, ▲▼ or a drag, edit, remove) goes as one POST /api/v1/plan; the week reloads as /plan's redirect leaves it.
 */
export function PlanTab({ wide }: { wide: boolean }): ReactNode {
  const search = useSearch();
  const [n, setN] = useState(0);
  const got = useJson<Drawn>(`/api/v1/plan${search}`, 0, n);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const busy = useRef(false);
  async function plan(body: URLSearchParams, where: Element): Promise<void> {
    if (busy.current) return;
    busy.current = true;
    const r = await fetch("/api/v1/plan", { method: "POST", body, cache: "no-store" }).catch(() => null);
    busy.current = false;
    if (!r?.ok) {
      say(where, await refused(r), true);
      setN((x) => x + 1);
      return;
    }
    go(weekPath(body.get("w")));
    setN((x) => x + 1);
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: `plan` reads only refs and setters
  const move = useCallback(
    (id: string, to: number, w: string): void => {
      const csrf = root?.querySelector<HTMLElement>(".plt")?.dataset["csrf"] ?? "";
      void plan(new URLSearchParams({ csrf, action: "move", id, to: String(to), w }), root ?? document.body);
    },
    [root],
  );
  useDrag(got && "data" in got ? root : null, move, got);
  function send(e: FormEvent): void {
    const f = e.target as HTMLFormElement;
    if (f.getAttribute("action") !== "/plan") return;
    e.preventDefault();
    void plan(bodyOf(f, (e.nativeEvent as SubmitEvent).submitter), f.closest(".ple, td, .plq, form") ?? f);
  }
  if (!got || !("data" in got)) return failed(got);
  if (wide)
    return (
      <Split
        ref={setRoot}
        className="drawn talk"
        onClick={follow}
        onSubmit={send}
        side={<Html s={got.data.list} className="side" />}
      >
        <Html s={got.data.pane} className="reader pad" />
      </Split>
    );
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links and forms inside
    <div ref={setRoot} className="pad drawn talk" onClick={follow} onSubmit={send}>
      <Html s={got.data.list} />
      <Html s={got.data.pane} />
    </div>
  );
}
