import { type ReactNode, useEffect, useState } from "react";
import { Icon } from "./icons.tsx";
import { kstStamp } from "./lib.tsx";
import type { Route } from "./nav.ts";

/** The board's three themes in click order, as board.js cycles them: the device's, then light, then dark. */
const THEMES = [null, "light", "dark"] as const;
type Theme = (typeof THEMES)[number];
const NAMES = { light: "라이트", dark: "다크" } as const;

function useTheme(): [Theme, () => void] {
  const [theme, set] = useState<Theme>(() => (document.documentElement.dataset["theme"] as Theme) ?? null);
  const next = (): void => {
    const t = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]!;
    try {
      if (t) localStorage.setItem("board-theme", t);
      else localStorage.removeItem("board-theme");
    } catch {}
    if (t) document.documentElement.dataset["theme"] = t;
    else delete document.documentElement.dataset["theme"];
    set(t);
  };
  return [theme, next];
}

function useClock(): number {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/**
 * The top bar: brand, where the page is (묶음 › 탭, and › the open item's `title`), the KST time and the theme; a phone's
 * menu button. `lead` sits at the left end, in one place whatever is folded, and `tail` at the right end. A phone with a
 * `title` has room for that alone: the brand, the path before it and the time are left out.
 */
export function TopBar({
  route,
  onMenu,
  lead,
  title,
  tail,
}: {
  route: Route;
  onMenu?: () => void;
  lead?: ReactNode;
  title?: string;
  tail?: ReactNode;
}): ReactNode {
  const [theme, nextTheme] = useTheme();
  const now = useClock();
  const tab = route.group.tabs.find(([k]) => k === route.tab)?.[1];
  const titleOnly = Boolean(onMenu && title);
  const themeName = `화면 테마: ${theme ? NAMES[theme] : "자동(기기 따름)"}`;
  return (
    <header className="top">
      {lead}
      {onMenu ? (
        <button type="button" className="ib" aria-label="보드 탐색 열기" onClick={onMenu}>
          <Icon name="menu" />
        </button>
      ) : (
        <span className="logo" aria-hidden="true">
          <Icon name="brand" size={18} />
        </span>
      )}
      {titleOnly ? null : <b className="brand">도리 보드</b>}
      <nav className={titleOnly ? "crumbs only" : "crumbs"} aria-label="현재 위치">
        {titleOnly ? (
          <b className="ctitle">{title}</b>
        ) : (
          <>
            <span>{route.group.label}</span>
            {onMenu ? null : (
              <>
                <span aria-hidden="true">›</span>
                {title ? (
                  <>
                    <span>{tab}</span>
                    <span aria-hidden="true">›</span>
                    <b className="ctitle">{title}</b>
                  </>
                ) : (
                  <b>{tab}</b>
                )}
              </>
            )}
          </>
        )}
      </nav>
      {titleOnly ? null : (
        <time className="clock">
          <span className="cd">{kstStamp(now).slice(0, 6)}</span>
          {kstStamp(now).slice(6)}
          <span className="cd"> KST</span>
        </time>
      )}
      <button
        type="button"
        className="ib"
        aria-label={`${themeName} · 눌러서 바꾸기`}
        title={themeName}
        onClick={nextTheme}
      >
        <Icon name={theme === "dark" ? "sun" : theme === "light" ? "moon" : "auto"} />
      </button>
      {tail}
    </header>
  );
}
