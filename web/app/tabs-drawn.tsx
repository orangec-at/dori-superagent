import {
  type FormEvent,
  type MouseEvent,
  type ReactNode,
  type SyntheticEvent,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { failed, go, useJson, useWide } from "./lib.tsx";
import { pathOf } from "./nav.ts";

/**
 * The 연결 and 옵시디언 tabs: the old tab's own HTML from the server (board-links-html.ts, board-vault-html.ts, escaped
 * there), its list on a phone and its wide pane beside it on a desktop, so both draw exactly as the old board does.
 */

type Drawn = { list: string; pane: string };

function Html({ s, className }: { s: string; className?: string | undefined }): ReactNode {
  return (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: server-rendered, escaped tab HTML (see above)
    <div className={className} dangerouslySetInnerHTML={{ __html: s }} />
  );
}

/** As the old tab: the cards on a phone, the map on a fold, both side by side on a desktop. */
export function MapTab({ wide }: { wide: boolean }): ReactNode {
  const got = useJson<Drawn>("/api/v1/map");
  const phone = !useWide("(min-width: 768px)");
  if (!got || !("data" in got)) return failed(got);
  if (!wide) return <Html s={phone ? got.data.list : got.data.pane} className="pad drawn" />;
  return (
    <div className="split drawn">
      <Html s={got.data.list} className="side" />
      <Html s={got.data.pane} className="reader pad" />
    </div>
  );
}

const subscribe = (cb: () => void): (() => void) => {
  addEventListener("popstate", cb);
  return () => removeEventListener("popstate", cb);
};
const VAULT = pathOf("log", "vault");
const vaultPath = (p: URLSearchParams): string => {
  p.delete("tab");
  const q = p.toString();
  return q ? `${VAULT}?${q}` : VAULT;
};

/** A click on one of the old tab's links, or its search, stays in the app: the vault's own query is the URL's. */
function stay(e: SyntheticEvent): void {
  if (e.type === "submit") {
    const form = e.target as HTMLFormElement;
    e.preventDefault();
    go(vaultPath(new URLSearchParams(new FormData(form) as unknown as Record<string, string>)));
    return;
  }
  const m = e as MouseEvent;
  if (m.button !== 0 || m.metaKey || m.ctrlKey || m.shiftKey || m.altKey) return;
  const href = (m.target as Element).closest("a")?.getAttribute("href");
  if (!href?.startsWith("/?")) return;
  const p = new URLSearchParams(href.slice(2));
  if (p.get("tab") !== "vault") return;
  m.preventDefault();
  go(vaultPath(p));
}

const CHAN = pathOf("run", "chan");

/** A click on one of the old 채널 tab's links (`/?tab=chan&d=`) opens that channel here instead. */
function chanLink(e: MouseEvent): void {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const href = (e.target as Element).closest("a")?.getAttribute("href");
  if (!href?.startsWith("/?")) return;
  const d = new URLSearchParams(href.slice(2).split("#")[0]).get("d");
  e.preventDefault();
  go(d ? `${CHAN}?d=${encodeURIComponent(d)}` : CHAN);
}

type Sent = "sending" | "sent" | "failed" | string | null;
const SAID: Record<string, string> = { sent: "보냈어요.", failed: "보내지 못했어요. 다시 보내 주세요." };

/**
 * The 채널 tab: the old tab's list and open channel, its composer sending through POST /api/v1/chan (the same checks
 * as /chan, answered `{result}`). The text stays in the box until the send is known to have gone; then the channel reloads.
 */
export function ChanTab({ wide }: { wide: boolean }): ReactNode {
  const search = useSyncExternalStore(subscribe, () => location.search);
  const [n, setN] = useState(0);
  const d = new URLSearchParams(search).get("d");
  // What the last send said, for the channel it went to only.
  const [last, setLast] = useState<{ d: string | null; r: Sent }>({ d: null, r: null });
  const sent = last.d === d ? last.r : null;
  const setSent = (r: Sent): void => setLast({ d, r });
  const got = useJson<Drawn>(`/api/v1/chan${d ? `?d=${encodeURIComponent(d)}&` : "?"}n=${n}`);
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (got && "data" in got) pane.current?.querySelector("#end")?.scrollIntoView({ block: "end" });
  }, [got]);
  async function send(e: FormEvent<HTMLDivElement>): Promise<void> {
    const form = e.target as HTMLFormElement;
    e.preventDefault();
    if (sent === "sending") return;
    setSent("sending");
    const body = new URLSearchParams(new FormData(form) as unknown as Record<string, string>);
    const r = await fetch("/api/v1/chan", { method: "POST", body }).catch(() => null);
    const result = r?.ok ? ((await r.json()) as { result: string }).result : r ? await r.text() : "failed";
    setSent(result);
    if (result === "sent") setN((x) => x + 1);
  }
  if (!got || !("data" in got)) return failed(got);
  const flash =
    sent && sent !== "sending" ? (
      <p className={sent === "sent" ? "flash" : "flash bad"} role="status">
        {SAID[sent] ?? sent}
      </p>
    ) : null;
  const open = got.data.pane ? (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links and form inside
    <div ref={pane} className={wide ? "reader pad" : "pad"} onClick={chanLink} onSubmit={(e) => void send(e)}>
      <Html s={got.data.pane} />
      {flash}
    </div>
  ) : null;
  if (!wide)
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated, as above
      <div className="drawn" onClick={open ? undefined : chanLink}>
        {open ?? <Html s={got.data.list} className="pad" />}
      </div>
    );
  return (
    <div className="split drawn">
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated, as above */}
      <div className="side" onClick={chanLink}>
        <Html s={got.data.list} />
      </div>
      {open ?? <p className="muted pad">채널을 고르면 메시지가 보여요.</p>}
    </div>
  );
}

export function VaultTab({ wide }: { wide: boolean }): ReactNode {
  const search = useSyncExternalStore(subscribe, () => location.search);
  const got = useJson<Drawn>(`/api/v1/vault${search}`);
  if (!got || !("data" in got))
    return got && "status" in got && got.status === 403 ? (
      <p className="muted pad">
        재일 님 tailnet 계정(또는 Cloudflare Access 허용 메일)으로 열어야 vault 를 볼 수 있어요.
      </p>
    ) : (
      failed(got)
    );
  // A desktop: the list beside the graph and the open note; narrower, the list alone carries them (its `.vx` part).
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated; the keyboard reaches the links and form inside, whose Enter is a click or submit
    <div className={wide ? "split drawn" : "drawn"} onClick={stay} onSubmit={stay}>
      <Html s={got.data.list} className={wide ? "list side" : "pad"} />
      {wide ? <Html s={got.data.pane} className="reader" /> : null}
    </div>
  );
}
