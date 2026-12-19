import { readAsk } from "./asks.ts";
import { askWhen } from "./board-asks-html.ts";
import { readCoupas } from "./board-coupas.ts";
import { coupasCard, coupasRow } from "./board-coupas-html.ts";
import { flashNote } from "./board-flash.ts";
import { boardState } from "./board-state.ts";
import { projectTasks } from "./board-tasks.ts";
import { taskCard } from "./board-tasks-html.ts";
import { askCard } from "./board-thread-html.ts";
import type { Store } from "./store.ts";

/**
 * board.js sends an answer button (확인 필요 POST /decide, 쿠파스 POST /coupas, a task's buttons on 할 일 POST /backlog)
 * in the background with Accept:
 * application/json. Such a request passed the same writer, origin and CSRF checks as a form; it gets the card's new
 * state instead of a redirect, so the page keeps its scroll and what is open. A form posted without the script (no
 * JSON in Accept) gets the redirect as before.
 */
export const wantsCard = (req: Request): boolean => (req.headers.get("accept") ?? "").includes("application/json");

/**
 * `seen`: the version the page sent was the board's version just before this write. `fresh`: the version now. Only
 * then may the page take the version after its write; otherwise something else changed too and the page says so.
 */
type Inline = { now: number; token: string; headers: Record<string, string>; seen: boolean; fresh: () => string };

/**
 * `card`: the card's new html, null when it stays as it was (held, failed). `gone`: the ask or post is no longer open,
 * so its buttons go. `held`: the delivery may have reached the lead, so the buttons stay off (pressing again would send
 * it twice). `v`: the version the page shows now, null when another change came before this write. `row`: 쿠파스 only,
 * the post's upload-table line.
 */
type CardReply = {
  card: string | null;
  row?: string;
  gone: boolean;
  held: boolean;
  note: string;
  bad: boolean;
  v: string | null;
};

const reply = (card: string | null, gone: boolean, flash: string, o: Inline, row?: string | null): Response =>
  Response.json(
    {
      card,
      ...(row ? { row } : {}),
      gone,
      held: flash === "held",
      ...flashNote(flash),
      v: o.seen ? o.fresh() : null,
    } satisfies CardReply,
    {
      headers: o.headers,
    },
  );

/**
 * The answer to a background /decide: the ask's card as marked now, unless nothing was marked (held, failed); `tidy`
 * (sent by a 확인 필요 card) draws it as that tab does.
 */
export function decideReply(home: string, id: string, flash: string, o: Inline, tidy = false): Response {
  const { card, gone } = decided(home, id, flash, o, tidy);
  return reply(card, gone, flash, o);
}

/** The ask's card after an answer, as {@link CardReply} says: none when held or failed, `gone` when it closed. */
function decided(
  home: string,
  id: string,
  flash: string,
  o: { now: number; token: string },
  tidy: boolean,
): { card: string | null; gone: boolean } {
  if (flash === "held" || flash === "failed") return { card: null, gone: false };
  const ask = readAsk(home, id);
  if (ask?.status !== "open") return { card: null, gone: true };
  const card = tidy ? askCard(ask, o.now, o.token, true, askWhen(ask, o.now), true) : askCard(ask, o.now, o.token);
  return { card, gone: false };
}

/**
 * The answer to the /app's POST /api/v1/decide, /request, /backlog, /coupas and /plan (docs/design/board-app.md 2.3):
 * `result` is sent, queued, held or failed, with the notice the old board shows; a decide, a task edit or a 쿠파스 mark
 * also carries its card as {@link decideReply}, {@link backlogReply} and {@link coupasReply} do.
 */
export function appReply(
  store: Store,
  kind: "decide" | "request" | "backlog" | "coupas" | "plan",
  id: string,
  flash: string,
  o: { now: number; token: string; headers: Record<string, string> },
  form: URLSearchParams,
): Response {
  const result = flash === kind ? "sent" : flash;
  const card =
    kind === "decide"
      ? decided(store.root, id, flash, o, form.get("tidy") === "1")
      : kind === "backlog"
        ? taskOf(store, form, o)
        : kind === "coupas"
          ? coupasOf(store.root, form.get("id") ?? "", o)
          : {};
  return Response.json({ result, ...card, held: flash === "held", ...flashNote(flash) }, { headers: o.headers });
}

/** The answer to a background /coupas the board accepted: the post's card with what posted.json says now. */
export function coupasReply(home: string, id: string, o: Inline): Response {
  const { card, gone, row } = coupasOf(home, id, o);
  return reply(card, gone, "coupas", o, row);
}

/** A post's card and upload-table line after a /coupas mark; `gone` when the post is no longer listed. */
function coupasOf(home: string, id: string, o: { now: number; token: string }) {
  const c = readCoupas(home);
  const card = coupasCard(c, id, o.token);
  return { card, row: coupasRow(c, id, o.token, o.now), gone: card === null };
}

/**
 * The answer to a background /backlog edit the board accepted: the task's card as the project's 할 일 shows it now, in
 * place; its column, order and the chip counts catch up at the next reload. A drop takes the buttons away; a card not
 * found otherwise (another project's `p`) keeps them.
 */
export function backlogReply(store: Store, form: URLSearchParams, o: Inline): Response {
  const { card, gone } = taskOf(store, form, o);
  return reply(card, gone, "backlog", o);
}

/** A task's card after a /backlog edit; `gone` when it was dropped (an added task has no card to replace). */
function taskOf(
  store: Store,
  form: URLSearchParams,
  o: { now: number; token: string },
): { card: string | null; gone: boolean } {
  const s = boardState(store, o.now);
  const g = s.projects.find((x) => x.name === form.get("p"));
  const t = g && projectTasks(g, s.bots, o.now).find((x) => x.id === form.get("id"));
  const card = g && t ? taskCard(t, g.name, o.token, o.now) : null;
  return { card, gone: card === null && form.get("action") === "drop" };
}
