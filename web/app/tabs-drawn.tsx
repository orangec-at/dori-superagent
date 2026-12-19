import { type MouseEvent, type ReactNode, type SyntheticEvent, useSyncExternalStore } from "react";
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
