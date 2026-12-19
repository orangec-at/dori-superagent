import "./app.css";
import { AppShell, BottomSheet, Button, SideNav, SideNavItem } from "@astryxdesign/core";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { GROUPS, type Group, pathOf, type Route, routeOf } from "./nav.ts";

type DocMeta = { id: string; title: string; date: string; project?: string; summary?: string };
type DocList = { list: DocMeta[]; projects: string[] };
type DocOpen = DocMeta & { scripts: string[] } & ({ html: string } | { frame: string });
declare global {
  var boardDoc: { mount?: (root: ParentNode) => Promise<void> } | undefined;
}

const subscribeRoute = (cb: () => void): (() => void) => {
  addEventListener("popstate", cb);
  return () => removeEventListener("popstate", cb);
};
function useRoute(): Route {
  return routeOf(useSyncExternalStore(subscribeRoute, () => location.pathname));
}
function go(path: string): void {
  history.pushState(null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
}

function useWide(query: string): boolean {
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const f = (): void => set(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [query]);
  return on;
}

type Loaded<T> = { data: T } | { status: number } | null;
function useJson<T>(url: string | null): Loaded<T> {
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
const failed = (got: Loaded<unknown>): ReactNode =>
  got && "status" in got ? (
    <p className="muted pad">{got.status === 403 ? "쓰기 권한이 있는 기기에서만 열 수 있어요." : "찾을 수 없어요."}</p>
  ) : (
    <p className="muted pad">불러오는 중…</p>
  );

const loaded = new Set<string>();
function loadScripts(srcs: string[]): Promise<void> {
  return srcs.reduce<Promise<void>>(
    (prev, src) =>
      prev.then(
        () =>
          new Promise((done) => {
            if (loaded.has(src)) return done();
            loaded.add(src);
            const s = document.createElement("script");
            s.src = src;
            s.onload = () => done();
            s.onerror = () => {
              loaded.delete(src);
              console.warn("board app: could not load", src);
              done();
            };
            document.body.append(s);
          }),
      ),
    Promise.resolve(),
  );
}

function Rail({ open }: { open: Group }): ReactNode {
  return (
    <nav className="rail" aria-label="묶음">
      {GROUPS.map((g) => (
        <button
          key={g.key}
          type="button"
          className={g === open ? "on" : ""}
          aria-current={g === open ? "page" : undefined}
          onClick={() => go(pathOf(g.key, g.tabs[0][0]))}
        >
          <span aria-hidden="true">{g.icon}</span>
          <small>{g.label}</small>
        </button>
      ))}
    </nav>
  );
}

const FOLD_KEY = "board-app-nav";
function TabList({ route, onPick }: { route: Route; onPick?: () => void }): ReactNode {
  return route.group.tabs.map(([key, label]) => (
    <SideNavItem
      key={key}
      label={label}
      isSelected={key === route.tab}
      onClick={() => {
        go(pathOf(route.group.key, key));
        onPick?.();
      }}
    />
  ));
}

function Tabs({ route }: { route: Route }): ReactNode {
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLD_KEY) === "1");
  return (
    <SideNav
      header={folded ? undefined : <b className="snh">{route.group.label}</b>}
      collapsible={{
        isCollapsed: folded,
        onCollapsedChange: (c: boolean) => {
          localStorage.setItem(FOLD_KEY, c ? "1" : "0");
          setFolded(c);
        },
      }}
    >
      <TabList route={route} />
    </SideNav>
  );
}

function DocsTab({ route, wide }: { route: Route; wide: boolean }): ReactNode {
  const docs = useJson<DocList>("/api/v1/docs");
  const open = useJson<DocOpen>(route.item ? `/api/v1/docs/${encodeURIComponent(route.item)}` : null);
  const doc = open && "data" in open ? open.data : null;
  const article = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (doc) void loadScripts(doc.scripts).then(() => article.current && globalThis.boardDoc?.mount?.(article.current));
  }, [doc]);
  const rows = docs && "data" in docs ? docs.data.list : null;
  const list = (
    <div className="dlist">
      {rows?.map((d) => (
        <a
          key={d.id}
          href={pathOf("log", "docs", d.id)}
          className={d.id === route.item ? "drow on" : "drow"}
          onClick={(e) => {
            e.preventDefault();
            go(pathOf("log", "docs", d.id));
          }}
        >
          <b>{d.title}</b>
          <span className="dd">
            {d.date.slice(0, 10)}
            {d.project ? ` · ${d.project}` : ""}
          </span>
          {d.summary ? <em>{d.summary}</em> : null}
        </a>
      )) ?? failed(docs)}
    </div>
  );
  const body = !route.item ? (
    <p className="muted pad">문서를 고르면 여기서 읽어요.</p>
  ) : !doc ? (
    failed(open)
  ) : "frame" in doc ? (
    <article className="md hd">
      <header className="dhead">
        <h1>{doc.title}</h1>
        {doc.summary ? <p className="dsum">{doc.summary}</p> : null}
      </header>
      <iframe
        className="hframe"
        sandbox="allow-scripts"
        src={doc.frame}
        title={doc.title}
        referrerPolicy="no-referrer"
      />
    </article>
  ) : (
    // The article is the 문서 tab's own HTML from the server (board-docs-html.ts docArticle), escaped there.
    // biome-ignore lint/security/noDangerouslySetInnerHtml: server-rendered, escaped markdown article
    <div ref={article} dangerouslySetInnerHTML={{ __html: doc.html }} />
  );
  if (!wide && route.item)
    return (
      <>
        <Button label="← 목록" variant="secondary" onClick={() => go(pathOf("log", "docs"))} />
        {body}
      </>
    );
  if (!wide) return list;
  return (
    <div className="split">
      {list}
      <div className="reader">{body}</div>
    </div>
  );
}

function Body({ route, wide }: { route: Route; wide: boolean }): ReactNode {
  if (route.tab === "docs") return <DocsTab route={route} wide={wide} />;
  const label = route.group.tabs.find(([k]) => k === route.tab)?.[1] ?? route.tab;
  return (
    <div className="pad">
      <h2>{label}</h2>
      <p className="muted">
        이 탭은 아직 옛 화면에 있어요. <a href={`/?tab=${route.tab}`}>옛 화면에서 열기</a>
      </p>
    </div>
  );
}

function App(): ReactNode {
  const route = useRoute();
  const phone = !useWide("(min-width: 768px)");
  const wide = useWide("(min-width: 1024px)");
  const [sheet, setSheet] = useState(false);
  if (phone)
    return (
      <div className="phone">
        <header className="pbar">
          <Button label="☰ 메뉴" variant="secondary" onClick={() => setSheet(true)} />
          <b>
            {route.group.label} · {route.group.tabs.find(([k]) => k === route.tab)?.[1]}
          </b>
        </header>
        <main>
          <Body route={route} wide={false} />
        </main>
        <BottomSheet label="보드 메뉴" isOpen={sheet} onOpenChange={setSheet}>
          <div className="sheetnav">
            <Rail open={route.group} />
            <SideNav>
              <TabList route={route} onPick={() => setSheet(false)} />
            </SideNav>
          </div>
        </BottomSheet>
      </div>
    );
  return (
    <AppShell
      variant="section"
      mobileNav={false}
      contentPadding={0}
      sideNav={
        <div className="double">
          <Rail open={route.group} />
          <Tabs route={route} />
        </div>
      }
    >
      <Body route={route} wide={wide} />
    </AppShell>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
