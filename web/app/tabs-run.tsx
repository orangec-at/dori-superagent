import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { failed, Html, Split, useJson, useSearch } from "./lib.tsx";
import { follow, say } from "./tabs-talk.tsx";

/**
 * The 돌아가는 것 tabs 미션, 에이전트, PR and 프로젝트: the old tab's own HTML from the server (board-list-html.ts,
 * board-mission-html.ts, board-detail-html.ts, board-projects-html.ts), its links moving here where the tab has moved
 * (appHref), and a project's task forms sending through POST /api/v1/backlog (the same checks as /backlog, answered
 * `{result}`) as board.js sends them on the old board.
 */

type Run = { list: string; pane?: string; side?: string };

/** The list beside the open item on a desktop; narrower, the open item alone (its ← goes back), else the list. */
function ListOrOpen({ got, open, wide }: { got: Run; open: ReactNode; wide: boolean }): ReactNode {
  if (!wide)
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links inside
      <div className="drawn talk" onClick={follow}>
        {open ?? <Html s={got.list} className="pad" />}
      </div>
    );
  const side = (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated, as above
    <div className="side" onClick={follow}>
      <Html s={got.list} />
    </div>
  );
  return (
    <Split className="drawn talk" side={side}>
      {open ?? <p className="muted pad">왼쪽에서 고르면 여기에 보여요.</p>}
    </Split>
  );
}

/** The 미션 tab: the missions, and the open one (`m`) with who takes part under it. */
export function MissionTab({ wide }: { wide: boolean }): ReactNode {
  const search = useSearch();
  const got = useJson<Run>(`/api/v1/mission${search}`);
  if (!got || !("data" in got)) return failed(got);
  const { pane, side } = got.data;
  const open = pane ? (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links inside
    <div className={wide ? "reader pad" : "pad"} onClick={follow}>
      <Html s={pane} />
      <Html s={side ?? ""} className="mside" />
    </div>
  ) : null;
  return <ListOrOpen got={got.data} open={open} wide={wide} />;
}

/** 에이전트 and PR: the old tab's list alone; a PR's row opens its lane's conversation on 작업. */
export function ListTab({ tab }: { tab: "agent" | "pr" }): ReactNode {
  const search = useSearch();
  const got = useJson<Run>(`/api/v1/${tab}${search}`);
  if (!got || !("data" in got)) return failed(got);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links inside
    <div className="pad drawn talk" onClick={follow}>
      <Html s={got.data.list} />
    </div>
  );
}

type Answer = { result: string; card?: string | null; gone?: boolean; note: string; bad: boolean };

/**
 * The 프로젝트 tab: the projects beside the open one (`p`, the first when none is picked), its tasks filtered by `k`.
 * A task's buttons (priority, drop, a decision's answer) replace that task's card with its new state; adding a task
 * reloads the project. A refusal or no network says so on the card and its buttons can be pressed again.
 */
export function ProjTab({ wide }: { wide: boolean }): ReactNode {
  const search = useSearch();
  const [n, setN] = useState(0);
  const got = useJson<Run>(`/api/v1/proj${search}${search ? "&" : "?"}n=${n}`);
  const picked = new URLSearchParams(search).has("p");
  const pane = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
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
  async function send(e: FormEvent): Promise<void> {
    const f = e.target as HTMLFormElement;
    if (f.getAttribute("action") !== "/backlog") return;
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    const card = f.closest("div.tk") ?? f;
    const body = new URLSearchParams(new FormData(f) as unknown as Record<string, string>);
    const by = (e.nativeEvent as SubmitEvent).submitter;
    if (by instanceof HTMLButtonElement && by.name) body.append(by.name, by.value);
    const set = f.querySelector("fieldset");
    if (set) set.disabled = true;
    const r = await fetch("/api/v1/backlog", { method: "POST", body, cache: "no-store" }).catch(() => null);
    const j: Answer | null = r?.ok ? ((await r.json().catch(() => null)) as Answer | null) : null;
    busy.current = false;
    if (set) set.disabled = false;
    if (r?.ok && !j) {
      say(card, "답을 읽지 못했어요. 반영됐을 수 있어 프로젝트를 다시 불러왔어요.", true);
      setN((x) => x + 1);
      return;
    }
    if (!j) {
      const why = r
        ? `보내지 못했어요 (${r.status} ${(await r.text().catch(() => "")).trim()}).`
        : "연결이 끊겨 보내지 못했어요.";
      say(card, `${why} 다시 눌러 주세요.`, true);
      return;
    }
    if (j.card) {
      const t = document.createElement("template");
      t.innerHTML = j.card;
      const next = t.content.firstElementChild;
      if (next) {
        if (card.id) next.id = card.id;
        card.replaceWith(next);
        say(next, j.note, j.bad);
        return;
      }
    }
    if (j.gone) for (const x of card.querySelectorAll("form, .tka")) x.remove();
    else if (body.get("action") === "add") {
      f.reset();
      setN((x) => x + 1);
    }
    say(card, j.note, j.bad);
  }
  if (!got || !("data" in got)) return failed(got);
  const open =
    wide || picked ? (
      // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links and forms inside
      <div ref={pane} className={wide ? "reader pad" : "pad"} onClick={follow} onSubmit={(e) => void send(e)}>
        <Html s={got.data.pane ?? ""} />
      </div>
    ) : null;
  return <ListOrOpen got={got.data} open={open} wide={wide} />;
}
