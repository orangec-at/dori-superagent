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

type Prompt = Event & { prompt: () => void; userChoice: Promise<{ outcome: string }> };
const ua = navigator.userAgent;
const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
/** The steps for a browser that hands over no install prompt: the same words as the old board's (board.js). */
const STEPS = /Discord|KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER|; wv\)/.test(ua)
  ? "앱 안 브라우저에서는 설치가 안 돼요. 오른쪽 위 메뉴 → '다른 브라우저(크롬)로 열기'로 연 뒤 '앱으로 설치'를 다시 눌러 주세요."
  : ios
    ? "Safari 아래 공유 버튼을 누르고 '홈 화면에 추가'를 고르면 앱처럼 열려요."
    : /SamsungBrowser/.test(ua)
      ? "아래 ≡ 메뉴 → '현재 페이지 추가' → '홈 화면'을 고르면 앱처럼 열려요."
      : "오른쪽 위 ⋮ 메뉴 → '앱 설치'(또는 '홈 화면에 추가')를 고르면 앱처럼 열려요.";

/** 앱으로 설치: Chrome's install sheet when it handed one over, else the steps for this browser; gone once installed. */
function useInstall(): { shown: boolean; steps: boolean; press: () => void } {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [steps, setSteps] = useState(false);
  const [shown, setShown] = useState(
    () => !matchMedia("(display-mode: standalone)").matches && !("standalone" in navigator && navigator.standalone),
  );
  useEffect(() => {
    navigator.serviceWorker?.register("/sw.js").catch((e) => console.warn("service worker not registered", e));
    const take = (e: Event): void => {
      e.preventDefault();
      setPrompt(e as Prompt);
    };
    const done = (): void => setShown(false);
    addEventListener("beforeinstallprompt", take);
    addEventListener("appinstalled", done);
    return () => {
      removeEventListener("beforeinstallprompt", take);
      removeEventListener("appinstalled", done);
    };
  }, []);
  const press = (): void => {
    if (!prompt) {
      setSteps(!steps);
      return;
    }
    setPrompt(null);
    prompt.prompt();
    void prompt.userChoice.then(({ outcome }) => outcome === "accepted" && setShown(false));
  };
  return { shown, steps, press };
}

/**
 * The top bar: brand, where the page is (묶음 › 탭, and › the open item's `title`), the KST time, the theme and 앱으로 설치;
 * a phone's menu button. `lead` sits at the left end, in one place whatever is folded.
 */
export function TopBar({
  route,
  onMenu,
  lead,
  title,
}: {
  route: Route;
  onMenu?: () => void;
  lead?: ReactNode;
  title?: string;
}): ReactNode {
  const [theme, nextTheme] = useTheme();
  const install = useInstall();
  const now = useClock();
  const tab = route.group.tabs.find(([k]) => k === route.tab)?.[1];
  const themeName = `화면 테마: ${theme ? NAMES[theme] : "자동(기기 따름)"}`;
  return (
    <>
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
        <b className="brand">도리 보드</b>
        <nav className="crumbs" aria-label="현재 위치">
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
        </nav>
        <time className="clock">
          <span className="cd">{kstStamp(now).slice(0, 6)}</span>
          {kstStamp(now).slice(6)}
          <span className="cd"> KST</span>
        </time>
        <button
          type="button"
          className="ib"
          aria-label={`${themeName} · 눌러서 바꾸기`}
          title={themeName}
          onClick={nextTheme}
        >
          <Icon name={theme === "dark" ? "sun" : theme === "light" ? "moon" : "auto"} />
        </button>
        {install.shown ? (
          <button type="button" className="ins2" onClick={install.press} aria-expanded={install.steps}>
            <Icon name="install" size={18} />
            <span>앱으로 설치</span>
          </button>
        ) : null}
      </header>
      {install.shown && install.steps ? <p className="steps">{STEPS}</p> : null}
    </>
  );
}
