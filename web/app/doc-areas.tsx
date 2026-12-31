import { type ReactNode, useEffect, useRef, useState } from "react";

export type Area = { key: string; label: string };
type Filed = { areas?: string[] };

/** The area picked in the 문서 list, kept on this device; one the board no longer has counts as 전체 (null). */
const AREA_KEY = "board-app-doc-area";
export function useDocArea(areas: Area[]): [string | null, (area: string | null) => void] {
  const [saved, setSaved] = useState(() => localStorage.getItem(AREA_KEY));
  const pick = (area: string | null): void => {
    if (area) localStorage.setItem(AREA_KEY, area);
    else localStorage.removeItem(AREA_KEY);
    setSaved(area);
  };
  return [areas.some((a) => a.key === saved) ? saved : null, pick];
}

/** What a row says after its date: its areas' names, or its project while it has none. */
export const filedAs = (areas: Area[], d: Filed & { project?: string }): string | undefined =>
  d.areas
    ? areas
        .filter((a) => d.areas?.includes(a.key))
        .map((a) => a.label)
        .join(", ")
    : d.project;

/**
 * The chips over the 문서 list: 전체, then each area with how many documents it has. One row that slides sideways where
 * the list has the screen (app.css), wrapped in the list's column on a desktop.
 */
export function AreaChips({
  areas,
  list,
  at,
  onPick,
}: {
  areas: Area[];
  list: Filed[];
  at: string | null;
  onPick: (area: string | null) => void;
}): ReactNode {
  const row = useRef<HTMLDivElement>(null);
  // A kept area may sit past the row's right edge: bring its chip in when the list opens.
  useEffect(() => {
    const on = row.current?.querySelector<HTMLElement>(".on");
    if (row.current && on) row.current.scrollLeft = on.offsetLeft - 60;
  }, []);
  const chip = (key: string | null, label: string, n: number): ReactNode => (
    <button
      key={key ?? ""}
      type="button"
      className={key === at ? "schip on" : "schip"}
      aria-pressed={key === at}
      onClick={() => {
        // Another list starts at its top, whichever box scrolls it at this width.
        for (let box = row.current?.parentElement; box; box = box.parentElement) box.scrollTop = 0;
        onPick(key);
      }}
    >
      {label}
      <small>{n}</small>
    </button>
  );
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would bring its own box and legend
    <div ref={row} className="dcats" role="group" aria-label="갈래">
      {chip(null, "전체", list.length)}
      {areas.map((a) => chip(a.key, a.label, list.filter((d) => d.areas?.includes(a.key)).length))}
    </div>
  );
}
