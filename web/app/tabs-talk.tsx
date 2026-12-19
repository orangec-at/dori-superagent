import {
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { failed, go, Html, useJson, useSearch } from "./lib.tsx";
import { pathOf } from "./nav.ts";

/**
 * The 확인 필요 and 작업 tabs and a row's conversation: the old tab's own HTML from the server (board-asks-html.ts,
 * board-work-html.ts, board-thread-html.ts), its answer buttons and message box sending through POST /api/v1/decide and
 * /api/v1/request (the same checks as /decide and /request, answered `{result}`), as board.js sends them on the old board.
 */

const ASKS = pathOf("now", "asks");
const WORK = pathOf("now", "work");

/** Where one of the old tabs' links (`/?tab=asks&proj=`, `/?f=`, `/?c=`) points here; null for any other link. */
function appHref(href: string): string | null {
  if (href !== "/" && !href.startsWith("/?")) return null;
  const [q = "", hash] = href.slice(2).split("#");
  const p = new URLSearchParams(q);
  const tab = p.get("tab") ?? "work";
  const keep = (path: string, keys: string[]): string => {
    const o = new URLSearchParams();
    for (const k of keys) {
      const x = p.get(k);
      if (x && !(k === "f" && x === "all")) o.set(k, x);
    }
    const s = o.toString();
    return `${path}${s ? `?${s}` : ""}${hash ? `#${hash}` : ""}`;
  };
  if (p.get("c")) return keep(WORK, ["f", "c"]);
  if (tab === "asks") return keep(ASKS, ["proj"]);
  return tab === "work" ? keep(WORK, ["f"]) : null;
}

/** A plain click on one of those links moves here instead of to the old board. */
function follow(e: MouseEvent): void {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const href = (e.target as Element).closest("a")?.getAttribute("href");
  const to = href ? appHref(href) : null;
  if (!to) return;
  e.preventDefault();
  go(to);
}

type Answer = { result: string; card?: string | null; gone?: boolean; held: boolean; note: string; bad: boolean };

function say(where: Element, text: string, bad: boolean): void {
  where.querySelector(".fnote")?.remove();
  if (!text) return;
  const p = Object.assign(document.createElement("p"), { className: bad ? "fnote bad" : "fnote", textContent: text });
  p.setAttribute("role", "status");
  where.append(p);
}

/**
 * Sends one ask card's answer, as board.js does: the card becomes its new state with the notice; a refusal or no network
 * says so and its buttons can be pressed again; a held answer keeps them off. True when the board took it.
 */
async function decide(form: HTMLFormElement, submitter: HTMLElement | null): Promise<boolean> {
  const card = form.closest("article.ask") ?? form;
  const body = new URLSearchParams(new FormData(form) as unknown as Record<string, string>);
  if (submitter instanceof HTMLButtonElement && submitter.name) body.append(submitter.name, submitter.value);
  const set = form.querySelector("fieldset");
  if (set) set.disabled = true;
  let why = "연결이 끊겨 보내지 못했어요. 다시 눌러 주세요.";
  try {
    const res = await fetch("/api/v1/decide", { method: "POST", body, cache: "no-store" });
    if (res.ok) {
      const j = (await res.json()) as Answer;
      if (j.card) {
        const t = document.createElement("template");
        t.innerHTML = j.card;
        const next = t.content.firstElementChild;
        if (next) {
          if (card.id) next.id = card.id;
          card.replaceWith(next);
          say(next, j.note, j.bad);
          return !j.bad;
        }
      }
      if (j.gone) for (const f of card.querySelectorAll("form")) f.remove();
      else if (set && !j.held) set.disabled = false;
      say(card, j.note, j.bad);
      return !j.bad;
    }
    why =
      res.status === 403
        ? "보내지 못했어요: 허용된 계정·기기가 아니거나 화면이 오래됐어요. 새로 불러와 주세요."
        : `보내지 못했어요 (${res.status} ${(await res.text()).trim()}). 다시 눌러 주세요.`;
  } catch {
    // no network: `why` says so
  }
  if (set) set.disabled = false;
  say(card, why, true);
  return false;
}

/** 전체 추천대로: its dialog lists what it sends; on 보내기 each shown ask with a recommendation is answered in turn. */
function bulk(b: HTMLButtonElement): void {
  const dlg = document.getElementById(b.dataset["bulk"] ?? "");
  if (!(dlg instanceof HTMLDialogElement)) return;
  dlg.returnValue = "";
  dlg.showModal();
  dlg.addEventListener(
    "close",
    async () => {
      if (dlg.returnValue !== "ok") return;
      const note = b.parentElement?.querySelector<HTMLElement>(".bnote");
      b.disabled = true;
      let ok = 0;
      let bad = 0;
      for (const row of b.closest("section")?.querySelectorAll<HTMLElement>(".arow[data-rec]") ?? []) {
        const f = row.querySelector<HTMLFormElement>('form[action="/decide"]');
        const pick = [...(f?.querySelectorAll<HTMLButtonElement>('button[name="choice"]') ?? [])].find(
          (x) => x.value === row.dataset["rec"],
        );
        if (!f || !pick || f.querySelector("fieldset")?.disabled) continue;
        if (note) {
          note.hidden = false;
          note.textContent = `보내는 중… ${ok + bad + 1}`;
        }
        if (await decide(f, pick)) ok++;
        else bad++;
      }
      if (note) note.textContent = bad ? `${ok}개 보냄, ${bad}개 실패 (그 카드에서 다시 눌러 주세요)` : `${ok}개 보냄`;
    },
    { once: true },
  );
}

/** A click inside the drawn HTML: 전체 추천대로, an area chip (kept on this device), else a link that stays here. */
function click(e: MouseEvent): void {
  const t = e.target as Element;
  const b = t.closest<HTMLButtonElement>("button[data-bulk]");
  if (b) {
    bulk(b);
    return;
  }
  const chip = t.closest<HTMLElement>("a[data-area]");
  if (chip) {
    try {
      localStorage.setItem(AREA, chip.dataset["area"] ?? "");
    } catch {
      // no localStorage: the chip stays in the address only
    }
  }
  follow(e);
}

/** An ask card's answer goes in the background; any other form (none today) posts as on the old board. */
function submit(e: FormEvent): void {
  const f = e.target as HTMLFormElement;
  if (f.getAttribute("action") !== "/decide") return;
  e.preventDefault();
  void decide(f, (e.nativeEvent as SubmitEvent).submitter);
}

const AREA = "dori-board-area";

/** The 확인 필요 tab: the area chips, then the asks by who answers them; a chip picked before opens again. */
export function AsksTab(): ReactNode {
  const search = useSearch();
  const got = useJson<{ list: string }>(`/api/v1/asks${search}`);
  useEffect(() => {
    if (new URLSearchParams(search).has("proj")) return;
    let kept: string | null = null;
    try {
      kept = localStorage.getItem(AREA);
    } catch {
      // no localStorage
    }
    if (!kept) return;
    history.replaceState(null, "", `${ASKS}?proj=${encodeURIComponent(kept)}`);
    dispatchEvent(new PopStateEvent("popstate"));
  }, [search]);
  if (!got || !("data" in got)) return failed(got);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links, buttons and forms inside
    <div className="pad drawn talk" onClick={click} onSubmit={submit}>
      <Html s={got.data.list} />
    </div>
  );
}

type Thread = { title: string; pane: string; composer: string };
type Sent = { c: string; result: string; note: string; bad: boolean } | null;

/**
 * A row's conversation: its record (with the asks waiting in it, answered as on 확인 필요) and the message box, which
 * sends through POST /api/v1/request. The text stays in the box only when it did not go (failed); a held message must
 * not be sent again, so it leaves the box too and the notice says to check.
 */
function Conversation({ c, wide }: { c: string; wide: boolean }): ReactNode {
  const [n, setN] = useState(0);
  const [sent, setSent] = useState<Sent>(null);
  // A ref, not state: two submits before a render (Enter twice, Ctrl+Enter and a click) must still send once.
  const busy = useRef(false);
  const got = useJson<Thread>(`/api/v1/thread/${encodeURIComponent(c)}?n=${n}`);
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (got && "data" in got) pane.current?.querySelector("#end")?.scrollIntoView({ block: "end" });
  }, [got]);
  async function send(e: FormEvent): Promise<void> {
    const f = e.target as HTMLFormElement;
    if (f.getAttribute("action") !== "/request") return submit(e);
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    try {
      await post(f);
    } finally {
      busy.current = false;
    }
  }
  async function post(f: HTMLFormElement): Promise<void> {
    const body = new URLSearchParams(new FormData(f) as unknown as Record<string, string>);
    const r = await fetch("/api/v1/request", { method: "POST", body, cache: "no-store" }).catch(() => null);
    const j: Answer | null = r?.ok ? ((await r.json().catch(() => null)) as Answer | null) : null;
    const note =
      j?.note ??
      (r?.ok
        ? "답을 읽지 못했어요. 다시 보내기 전에 대화를 새로 불러와 확인해 주세요."
        : r
          ? `보내지 못했어요 (${r.status} ${(await r.text().catch(() => "")).trim()}).`
          : "연결이 끊겨 보내지 못했어요.");
    setSent({ c, result: j?.result ?? "failed", note, bad: j?.bad ?? true });
    if (j && j.result !== "failed") {
      f.reset();
      setN((x) => x + 1);
    }
  }
  function key(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    if (t instanceof HTMLTextAreaElement && e.key === "Enter" && (e.metaKey || e.ctrlKey)) t.form?.requestSubmit();
  }
  if (!got || !("data" in got))
    return got && "status" in got && got.status === 404 ? (
      <p className="muted pad">이 대화는 이제 없어요.</p>
    ) : (
      failed(got)
    );
  const flash = sent?.c === c ? sent : null;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: delegated; the keyboard reaches the links and forms inside
    <div
      ref={pane}
      className={`talk thread ${wide ? "reader pad" : "pad"}`}
      onClick={click}
      onSubmit={(e) => void send(e)}
      onKeyDown={key}
    >
      <Html s={got.data.pane} />
      <div className="cbox">
        {flash ? (
          <p className={flash.bad ? "flash bad" : "flash"} role="status">
            {flash.note}
          </p>
        ) : null}
        <Html s={got.data.composer} />
      </div>
    </div>
  );
}

/**
 * The 작업 tab: the rows (with the 내 차례 filter) beside the open conversation on a desktop, the lead's when none is
 * picked; narrower, the list alone until a row is opened, then its conversation with ← back to the list.
 */
export function WorkTab({ wide }: { wide: boolean }): ReactNode {
  const search = useSearch();
  const p = new URLSearchParams(search);
  const c = p.get("c") ?? (wide ? "lead" : null);
  const got = useJson<{ list: string }>(`/api/v1/work${search}`);
  const loaded = Boolean(got && "data" in got);
  useEffect(() => {
    if (!loaded || !location.hash) return;
    let id = location.hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // a malformed hash: look it up as written
    }
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [loaded]);
  if (!wide && c) return <Conversation c={c} wide={false} />;
  if (!got || !("data" in got)) return failed(got);
  if (!wide)
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links inside
      <div className="drawn talk" onClick={follow}>
        <Html s={got.data.list} className="pad" />
      </div>
    );
  return (
    <div className="split drawn talk">
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated, as above */}
      <div className="side" onClick={follow}>
        <Html s={got.data.list} />
      </div>
      {c ? <Conversation c={c} wide /> : null}
    </div>
  );
}
