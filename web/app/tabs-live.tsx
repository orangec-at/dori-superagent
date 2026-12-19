import { type ReactNode, useEffect, useRef, useState } from "react";
import { failed, Html, useJson, useSearch } from "./lib.tsx";
import { follow, submit } from "./tabs-talk.tsx";

/**
 * The 지금 group's 지금 and 사무실 tabs: the old tab's own HTML from the server (board-live-html.ts, board-office-html.ts,
 * board-office-hq.ts), read again every 30 s as board.js reloads its `data-live` parts. Opening an ask on 사무실 (`d`)
 * sends POST /api/v1/office/opened once, where the old board's GET marks it: a read, a HEAD or a reload never does.
 */

const EVERY = 30_000;

/** The 지금 tab: how many bots are in each state, then the bots, at work first. */
export function LiveTab(): ReactNode {
  const got = useJson<{ list: string }>("/api/v1/live", EVERY);
  if (!got || !("data" in got)) return failed(got);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links inside
    <div className="pad drawn talk" onClick={follow}>
      <Html s={got.data.list} />
    </div>
  );
}

type Office = { list: string; pane: string; side: string; csrf: string };

/**
 * The 사무실 tab: the floors' links (a desktop's side column), then the open ask (`d`) with its answer buttons over
 * 대표실's kanban and the building. A seat opens its conversation on 작업.
 */
export function OfficeTab({ wide }: { wide: boolean }): ReactNode {
  const search = useSearch();
  const [n, setN] = useState(0);
  const got = useJson<Office>(`/api/v1/office${search}`, EVERY, n);
  const d = new URLSearchParams(search).get("d");
  const csrf = got && "data" in got ? got.data.csrf : null;
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (!d || !csrf || sent.current === d) return;
    sent.current = d;
    const body = new URLSearchParams({ csrf, id: d });
    void fetch("/api/v1/office/opened", { method: "POST", body, cache: "no-store" })
      .then((r) => r.ok && setN((x) => x + 1))
      .catch(() => undefined);
  }, [d, csrf]);
  if (!got || !("data" in got)) return failed(got);
  const { list, pane, side } = got.data;
  const main = (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links and forms inside
    <div className={wide ? "reader pad" : "pad"} onClick={follow} onSubmit={submit}>
      {side ? <Html s={side} className="ofd" /> : null}
      <Html s={pane} />
    </div>
  );
  if (!wide) return <div className="drawn talk">{main}</div>;
  return (
    <div className="split drawn talk">
      <div className="side">
        <Html s={list} />
      </div>
      {main}
    </div>
  );
}
