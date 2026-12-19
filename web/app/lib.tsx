import { type ReactNode, useEffect, useState } from "react";

/** Moves the /app router: the URL is the one source of what is open. */
export function go(path: string): void {
  history.pushState(null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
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
/** One /api/v1 read: null while it loads, the status when it failed (0 for the network), a late answer dropped. */
export function useJson<T>(url: string | null): Loaded<T> {
  const [got, set] = useState<Loaded<T>>(null);
  useEffect(() => {
    set(null);
    if (!url) return;
    let live = true;
    void fetch(url)
      .then(async (r): Promise<Loaded<T>> => (r.ok ? { data: (await r.json()) as T } : { status: r.status }))
      .catch((): Loaded<T> => ({ status: 0 }))
      .then((next) => live && set(next));
    return () => {
      live = false;
    };
  }, [url]);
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
