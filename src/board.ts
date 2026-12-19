import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Server } from "bun";
import { type Ask, markOpened, markSent, openAsk } from "./asks.ts";
import { boardAuth, hostnameOf, LOOPBACK_HOSTS } from "./board-auth.ts";
import { appDefaultAnswer } from "./board-app-default.ts";
import { appApi, appPage, appSent, appWrite, isAppApi, isAppPage, isReaderApi, openedPost } from "./board-app.ts";
import { avatarResponse } from "./board-avatars.ts";
import { backlogPost } from "./board-backlog.ts";
import { appendChat } from "./board-chat.ts";
import { chanApi, chanPost } from "./board-chan.ts";
import { COUPAS_FILES, coupasPost } from "./board-coupas.ts";
import { readLinks } from "./board-links-file.ts";
import { IDEA_BODY_MAX, ideasPost } from "./board-ideas.ts";
import { planPost } from "./board-plan.ts";
import { SHEET_BODY_MAX, sheetsPost } from "./board-sheets.ts";
import { tabReads } from "./board-tab-reads.ts";
import { type BoardOptions, decideEnvelope, requestEnvelope } from "./board-config.ts";
import { boardHtml, REQUEST_MAX } from "./board-html.ts";
import { appReply, backlogReply, coupasReply, decideReply, wantsCard } from "./board-inline.ts";
import { tabLive } from "./board-lead-live.ts";
import { liveState } from "./board-live.ts";
import { readTimelines } from "./board-timeline.ts";
import { boardVersions } from "./board-version.ts";
import { viewOf } from "./board-list-html.ts";
import { MANIFESTS } from "./board-manifest.ts";
import { boardState } from "./board-state.ts";
import { SECURITY_HEADERS, staticResponse, text } from "./board-static.ts";
import { rows } from "./board-status.ts";
import { threadOf } from "./board-thread.ts";
import { pageSources } from "./channel-source.ts";
import { failureDetail } from "./delivery.ts";
import { docsResponse } from "./doc-frame.ts";
import { PaneGone, Refusal } from "./refusal.ts";
import type { Store } from "./store.ts";

const BODY_MAX = 8 * 1024;
const WRITES = ["decide", "request", "chan", "backlog", "coupas", "sheets", "ideas", "plan"] as const;
/** The JSON reads: answered only to a viewer board-auth.ts accepts as a writer (they carry what the page shows). */
const READ_API: Record<string, (store: Store, now: number, o: BoardOptions) => unknown> = {
  "/api/board": boardState,
  "/api/live": (store, now, o) => liveState(store, now, o.office?.gateway),
};

/**
 * Serves the phone board. Reads are open to anyone who reaches the loopback port (tailscale serve limits that to the
 * tailnet, Cloudflare Access to its allowed logins). A write (POST /decide, POST /request) is accepted only from a
 * writer board-auth.ts accepts, from that writer's own https origin, with the CSRF token bound to that writer. It delivers
 * text to the lead, posts to Discord, edits the backlog, marks a 쿠파스 post (DORI_HOME/coupas-copy/posted.json only), saves
 * a sheet (DORI_HOME/sheets only) and an idea card (DORI_HOME/ideas, DORI_HOME/docs) and the 계획 tab (DORI_HOME/plan): no merge, done or deploy path.
 */
export function serveBoard(store: Store, o: BoardOptions): Server<undefined> {
  if (!LOOPBACK_HOSTS.has(o.host))
    throw new Refusal("dori board listens on loopback only; expose it with tailscale serve");
  const secret = randomBytes(32);
  const tokenFor = (id: string): string => createHmac("sha256", secret).update(id).digest("hex");
  const auth = boardAuth(o.config, { now: o.now, ...(o.fetchCerts ? { fetchCerts: o.fetchCerts } : {}) });
  const log = o.log ?? ((line: string) => console.log(line));
  const stamp = (): string => new Date(o.now()).toISOString();
  const reject = (kind: string, code: string, why: string, status: number): Response => {
    log(`BOARD_REJECT ${stamp()} ${kind} ${status} ${code}`);
    return text(why, status);
  };
  const sources = o.sources ?? [];
  const versions = boardVersions(store, o.now, sources);
  async function write(req: Request, kind: (typeof WRITES)[number] | "opened", app = false): Promise<Response> {
    const w = await auth.writer(req);
    if ("code" in w) return reject(kind, w.code, w.why, 403);
    if (req.headers.get("origin") !== w.origin) return reject(kind, "origin", "forbidden: cross-origin request", 403);
    const site = req.headers.get("sec-fetch-site");
    if (site !== null && site !== "same-origin") return reject(kind, "site", "forbidden: cross-site request", 403);
    if (!(req.headers.get("content-type") ?? "").startsWith("application/x-www-form-urlencoded"))
      return reject(kind, "type", "unsupported content type", 415);
    const max = kind === "sheets" ? SHEET_BODY_MAX : kind === "ideas" ? IDEA_BODY_MAX : BODY_MAX;
    if (Number(req.headers.get("content-length") ?? "0") > max) return reject(kind, "size", "too large", 413);
    const raw = await req.text();
    if (raw.length > max) return reject(kind, "size", "too large", 413);
    const form = new URLSearchParams(raw);
    const given = Buffer.from(form.get("csrf") ?? "");
    const want = Buffer.from(tokenFor(w.id));
    if (given.length !== want.length || !timingSafeEqual(given, want))
      return reject(kind, "csrf", "forbidden: stale page, reload the board", 403);
    const out = {
      reject: (code: string, why: string, n: number) => reject(kind, code, why, n),
      log,
      headers: SECURITY_HEADERS,
    };
    if (kind === "opened") return openedPost(store.root, o.now(), form);
    if (kind === "chan") return (app ? chanApi : chanPost)(sources, form, out);
    if (kind === "sheets") return sheetsPost(store.root, o.now(), form, out, wantsCard(req));
    if (kind === "ideas") return appSent(ideasPost(store.root, o.now(), form, out), app);
    // A background answer (board.js) gets the card's new state; the checks above are the same for it.
    const card0 = { token: tokenFor(w.id), headers: SECURITY_HEADERS };
    const card = wantsCard(req) ? { ...card0, now: o.now(), fresh: versions.fresh } : null;
    // Known gap (#78 review LOW 1): a change landing between this comparison and the write is folded into `v`.
    const inline = card && { ...card, seen: form.get("v") === versions.fresh() };
    if (kind === "backlog") {
      const res = backlogPost(store, o.now(), form, out);
      if (app && res.status === 303) return appReply(store, kind, "", "backlog", { ...card0, now: o.now() }, form);
      if (app) return res;
      const edit = res.status === 303 && form.get("action") !== "add";
      return inline && edit ? backlogReply(store, form, inline) : res;
    }
    if (kind === "coupas" || kind === "plan") {
      const res = kind === "plan" ? planPost(store.root, form, out) : coupasPost(store.root, o.now(), form, out);
      if (res.status !== 303) return res;
      if (app) return appReply(store, kind, "", kind, { ...card0, now: o.now() }, form);
      return inline && kind === "coupas" ? coupasReply(store.root, form.get("id") ?? "", inline) : res;
    }
    const done = (flash: string, c = "lead"): Response =>
      app
        ? appReply(store, kind, id, flash, { ...card0, now: o.now() }, form)
        : inline && kind === "decide"
          ? decideReply(store.root, id, flash, inline, form.get("tidy") === "1")
          : new Response(null, {
              status: 303,
              headers: {
                location: kind === "request" ? `/?c=${encodeURIComponent(c)}&sent=${flash}#end` : `/?sent=${flash}`,
                ...SECURITY_HEADERS,
              },
            });
    let envelope: string;
    let said: string;
    let id = "";
    let choice = "";
    let thread = "lead";
    if (kind === "decide") {
      id = form.get("id") ?? "";
      choice = form.get("choice") ?? "";
      let ask: Ask;
      try {
        ask = openAsk(store.root, id, choice);
      } catch (e) {
        if (e instanceof Refusal) return reject(kind, "ask", e.message, 409);
        throw e;
      }
      // A double tap or a resubmitted form: the lead already has this answer.
      if (ask.sent?.choice === choice) {
        log(`BOARD_DUP ${stamp()} ${kind}`);
        return done(kind);
      }
      envelope = decideEnvelope(id, choice);
      said = `${id}: ${choice}. ${ask.options.find((x) => x.key === choice)?.text ?? ""}`.trim();
    } else {
      said = (form.get("text") ?? "").trim();
      if (said === "") return reject(kind, "empty", "empty request", 400);
      if (said.length > REQUEST_MAX)
        return reject(kind, "length", `request longer than ${REQUEST_MAX} characters`, 413);
      // A message written in a bot or lane conversation says which one it is about; the answer still comes to the lead's.
      const about = form.get("c") ?? "lead";
      const known = about !== "lead" && rows(boardState(store, o.now()), o.now()).some((r) => r.id === about);
      envelope = requestEnvelope(known ? `(${about}) ${said}` : said);
      if (known) thread = about;
    }
    let result: string;
    try {
      result = await o.toLead(envelope);
    } catch (e) {
      log(`BOARD_FAILED ${stamp()} ${kind} len=${envelope.length} ${failureDetail(e)}`);
      // Not a 5xx: Cloudflare would replace it with its own error page. Nothing was queued: the board asks to send again.
      if (!(e instanceof PaneGone)) return done("failed", thread);
      // The lead's pane is gone but the message waits in its inbox: like HELD, it must not be sent again.
      result = "HELD";
    }
    log(`BOARD_WRITE ${stamp()} ${kind} len=${envelope.length} ${result}`);
    appendChat(store.root, { at: o.now(), from: "operator", text: said, kind, delivery: result });
    // HELD: the delivery may not have reached the lead's pane (dori inbox ack/resend settles it), so the card must not
    // say sent and the operator is told to check instead.
    if (result === "HELD") return done("held");
    if (kind === "decide") {
      try {
        markSent(store.root, id, choice, o.now());
      } catch (e) {
        // The lead closed the ask while the answer was on its way: it was still delivered.
        if (!(e instanceof Refusal)) throw e;
      }
    }
    return done(result === "QUEUED" ? "queued" : kind);
  }

  return Bun.serve({
    hostname: o.host,
    port: o.port,
    async fetch(req) {
      const url = new URL(req.url);
      if (req.method === "POST") {
        if (!auth.knownHost(hostnameOf(req))) return reject("write", "host", "forbidden: unknown host", 403);
        // The /app's sends (docs/design/board-app.md 2.3) take the same checks; only their answer differs.
        const app = appWrite(url.pathname);
        if (app) return write(req, app, true);
        const kind = WRITES.find((k) => url.pathname === `/${k}` || (k === "chan" && url.pathname === "/discord"));
        return kind ? write(req, kind) : text("not found", 404);
      }
      if (req.method !== "GET" && req.method !== "HEAD") return text("method not allowed", 405);
      if (!auth.knownHost(hostnameOf(req))) return reject("read", "host", "forbidden: unknown host", 403);
      const moved = appDefaultAnswer(url, o.config.appDefault);
      if (moved) return moved;
      if (url.pathname === "/") {
        const w = await auth.writer(req);
        const flash = url.searchParams.get("sent") ?? undefined;
        const now = o.now();
        const view = viewOf(url.searchParams);
        if (view.tab === "office" && view.d && !("code" in w)) markOpened(store.root, view.d, now);
        const state = boardState(store, now);
        const html = boardHtml(threadOf(store, state, view.c ?? "lead"), state, now, {
          quotas: "code" in w ? null : (o.quotas?.read(now) ?? null),
          quotasOpen: !/(?:^|;\s*)board-quotas=0/.test(req.headers.get("cookie") ?? ""),
          token: "code" in w ? null : tokenFor(w.id),
          version: versions.page(state, view),
          view,
          links: view.tab === "map" ? readLinks(store.root) : null,
          live: await tabLive(view.tab, store, now, o.office),
          timelines: view.tab === "timeline" ? readTimelines(store.root) : null,
          ...tabReads(store.root, view, {
            source: o.vault ?? null,
            params: url.searchParams,
            allowed: view.tab === "vault" && !("code" in (await auth.reader(req))),
            now,
          }),
          channels: pageSources(sources, !("code" in w)),
          ...(flash ? { flash } : {}),
        });
        return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", ...SECURITY_HEADERS } });
      }
      // A document's picture or HTML frame is read under the same check as the 문서 tab on `/`: a GET from a known host.
      if (url.pathname.startsWith("/docs/")) return docsResponse(store.root, url);
      if (isAppPage(url.pathname)) return appPage();
      if (isAppApi(url.pathname)) {
        const w = await (isReaderApi(url.pathname) ? auth.reader(req) : auth.writer(req));
        if ("code" in w) return reject("read", w.code, w.why, 403);
        const x = { now: o.now(), token: tokenFor(w.id), vault: o.vault ?? null, sources: pageSources(sources, true) };
        return (await appApi(store, url, { ...x, office: o.office })) ?? text("not found", 404);
      }
      if (url.pathname === "/api/version")
        return Response.json({ v: versions.polled(url.searchParams.get("scope")) }, { headers: SECURITY_HEADERS });
      const api = READ_API[url.pathname];
      if (api) {
        const w = await auth.writer(req);
        return "code" in w
          ? reject("read", w.code, w.why, 403)
          : Response.json(api(store, o.now(), o), { headers: SECURITY_HEADERS });
      }
      const file = COUPAS_FILES[url.pathname];
      if (file) return file(store.root, url.searchParams.get("id") ?? "", SECURITY_HEADERS);
      if (url.pathname.startsWith("/avatar/")) return avatarResponse(store.root, url.pathname.slice("/avatar/".length));
      const manifest = MANIFESTS[url.pathname];
      if (manifest) return Response.json(manifest, { headers: { "content-type": "application/manifest+json" } });
      return staticResponse(url.pathname, req) ?? text("not found", 404);
    },
  });
}
