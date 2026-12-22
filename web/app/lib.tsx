import { type ComponentProps, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** Moves the /app router: the URL is the one source of what is open. */
export function go(path: string): void {
  history.pushState(null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
}

const onMove = (cb: () => void): (() => void) => {
  addEventListener("popstate", cb);
  return () => removeEventListener("popstate", cb);
};
/** The URL's query, kept current as the router moves. */
export const useSearch = (): string => useSyncExternalStore(onMove, () => location.search);

/**
 * Server-rendered tab HTML: the old tab's own markup, escaped where it is drawn (board-*-html.ts), so a tab here draws
 * exactly as the old board does.
 */
export function Html({ s, className }: { s: string; className?: string | undefined }): ReactNode {
  return (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: server-rendered, escaped tab HTML (see above)
    <div className={className} dangerouslySetInnerHTML={{ __html: s }} />
  );
}

/**
 * A list beside its pane: the one layout every wide tab with a list uses, the 문서 tab's too. It fills what the shell's
 * content box leaves under the page bar and sets no height of its own (app.css `.split`). The content box does not
 * scroll; the list and the pane each scroll on their own, so wherever the pointer is, exactly one box moves. Without a
 * `side` (a folded list) the pane takes the width.
 */
export function Split({
  side,
  children,
  className,
  ...div
}: ComponentProps<"div"> & { side: ReactNode; className: string }): ReactNode {
  return (
    <div className={`${side == null ? "split one" : "split"} ${className}`} {...div}>
      {side}
      {children}
    </div>
  );
}

export function useWide(query: string): boolean {
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const f = (): void => set(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [query]);
  return on;
}

export type Loaded<T> = { data: T } | { status: number } | null;
/**
 * One /api/v1 read: null while it loads, the status when it failed (0 for the network), a late answer dropped. With
 * `every` (ms) it is read again that often, and once more each time `again` changes, the last answer kept on screen
 * until the next one lands; only a new `url` clears it.
 */
export function useJson<T>(url: string | null, every = 0, again = 0): Loaded<T> {
  const [got, set] = useState<Loaded<T>>(null);
  const shown = useRef<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `again` is the caller's ask to read once more
  useEffect(() => {
    if (shown.current !== url) set(null);
    shown.current = url;
    if (!url) return;
    let live = true;
    const read = (): void =>
      void fetch(url, { cache: "no-store" })
        .then(async (r): Promise<Loaded<T>> => (r.ok ? { data: (await r.json()) as T } : { status: r.status }))
        .catch((): Loaded<T> => ({ status: 0 }))
        .then((next) => live && set(next));
    read();
    const timer = every ? setInterval(read, every) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [url, every, again]);
  return got;
}

export const failed = (got: Loaded<unknown>): ReactNode =>
  got && "status" in got ? (
    <p className="muted pad">{got.status === 403 ? "쓰기 권한이 있는 기기에서만 열 수 있어요." : "찾을 수 없어요."}</p>
  ) : (
    <p className="muted pad">불러오는 중…</p>
  );

/** The time in KST as the board shows it: "12.19 15:23" (MM.DD HH:MM). */
export const kstStamp = (at: number): string =>
  new Date(at + 9 * 3_600_000).toISOString().slice(5, 16).replace("-", ".").replace("T", " ");
