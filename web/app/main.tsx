import "./app.css";
import { AppShell, BottomSheet, Button, SideNav, SideNavItem } from "@astryxdesign/core";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { TopBar } from "./chrome.tsx";
import { Icon, tabIcon } from "./icons.tsx";
import { failed, go, useJson, useWide } from "./lib.tsx";
import { GROUPS, type Group, pathOf, type Route, routeOf } from "./nav.ts";
import { ChanTab, MapTab, VaultTab } from "./tabs-drawn.tsx";
import { LiveTab, OfficeTab } from "./tabs-live.tsx";
import { LedgerTab, MachinesTab, TimelineTab } from "./tabs-files.tsx";
import { BacklogTab, CoupasTab, IdeasTab, PlanTab, SheetsTab } from "./tabs-pile.tsx";
import { ListTab, MissionTab, ProjTab } from "./tabs-run.tsx";
import { SianTab } from "./tabs-sian.tsx";
import { AsksTab, WorkTab } from "./tabs-talk.tsx";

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

/** The rail: one icon per group; `labeled` (the phone's sheet) puts the group's name under it. */
function Rail({ open, labeled = false }: { open: Group; labeled?: boolean }): ReactNode {
  return (
    <nav className={labeled ? "rail labeled" : "rail"} aria-label="묶음">
      {GROUPS.map((g) => (
        <button
          key={g.key}
          type="button"
          className={g === open ? "on" : ""}
          aria-current={g === open ? "page" : undefined}
          aria-label={g.label}
          title={g.label}
          onClick={() => go(pathOf(g.key, g.tabs[0][0]))}
        >
          <Icon name={g.key} size={labeled ? 20 : 22} />
          {labeled ? <small>{g.label}</small> : null}
        </button>
      ))}
    </nav>
  );
}

function TabList({ route, onPick }: { route: Route; onPick?: () => void }): ReactNode {
  return route.group.tabs.map(([key, label]) => (
    <SideNavItem
      key={key}
      label={label}
      icon={tabIcon(key)}
      isSelected={key === route.tab}
      onClick={() => {
        go(pathOf(route.group.key, key));
        onPick?.();
      }}
    />
  ));
}

/** The tab list folds away whole (0px): the page's own bar then holds the button that brings it back. */
const FOLD_KEY = "board-app-nav";
function useFold(wide: boolean): [boolean, (f: boolean) => void] {
  const [saved, setSaved] = useState(() => localStorage.getItem(FOLD_KEY));
  const set = (f: boolean): void => {
    localStorage.setItem(FOLD_KEY, f ? "1" : "0");
    setSaved(f ? "1" : "0");
  };
  // A fold (768..1023px) starts with the list folded until the operator chose; a desktop starts with it open.
  return [saved === null ? !wide : saved === "1", set];
}

function TabsNav({ route, onFold }: { route: Route; onFold: () => void }): ReactNode {
  return (
    <SideNav
      header={
        <div className="snh">
          <b>{route.group.label}</b>
          <button type="button" className="ib" aria-label="탭 목록 접기" title="탭 목록 접기" onClick={onFold}>
            <Icon name="fold" size={18} />
          </button>
        </div>
      }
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
        // The same sandbox as the 문서 tab's frame (src/doc-frame.ts DOC_SANDBOX): a link may open a new tab.
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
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
  if (route.tab === "sian") return <SianTab wide={wide} />;
  if (route.tab === "ledger") return <LedgerTab route={route} />;
  if (route.tab === "machines") return <MachinesTab />;
  if (route.tab === "timeline") return <TimelineTab />;
  if (route.tab === "map") return <MapTab wide={wide} />;
  if (route.tab === "vault") return <VaultTab wide={wide} />;
  if (route.tab === "chan") return <ChanTab wide={wide} />;
  if (route.tab === "asks") return <AsksTab />;
  if (route.tab === "live") return <LiveTab />;
  if (route.tab === "office") return <OfficeTab wide={wide} />;
  if (route.tab === "work") return <WorkTab wide={wide} />;
  if (route.tab === "mission") return <MissionTab wide={wide} />;
  if (route.tab === "agent" || route.tab === "pr") return <ListTab tab={route.tab} />;
  if (route.tab === "proj") return <ProjTab wide={wide} />;
  if (route.tab === "backlog") return <BacklogTab />;
  if (route.tab === "coupas") return <CoupasTab wide={wide} />;
  if (route.tab === "plan") return <PlanTab wide={wide} />;
  if (route.tab === "ideas") return <IdeasTab wide={wide} />;
  if (route.tab === "sheets") return <SheetsTab />;
  return (
    <div className="pad">
      <p className="muted">
        이 탭은 아직 옛 화면에 있어요. <a href={`/?tab=${route.tab}`}>옛 화면에서 열기</a>
      </p>
    </div>
  );
}

/** The bar over a tab's page: the button that brings a folded tab list back, the tab's icon and name. */
function PageBar({ route, folded, onUnfold }: { route: Route; folded: boolean; onUnfold: () => void }): ReactNode {
  const label = route.group.tabs.find(([k]) => k === route.tab)?.[1] ?? route.tab;
  return (
    <div className="pbar2">
      {folded ? (
        <button type="button" className="ib" aria-label="탭 목록 펼치기" title="탭 목록 펼치기" onClick={onUnfold}>
          <Icon name="unfold" size={18} />
        </button>
      ) : null}
      {tabIcon(route.tab)}
      <b>{label}</b>
    </div>
  );
}

function App(): ReactNode {
  const route = useRoute();
  const phone = !useWide("(min-width: 768px)");
  const wide = useWide("(min-width: 1024px)");
  const [folded, setFolded] = useFold(wide);
  const [sheet, setSheet] = useState(false);
  if (phone)
    return (
      <div className="phone">
        <TopBar route={route} onMenu={() => setSheet(true)} />
        <PageBar route={route} folded={false} onUnfold={() => setSheet(true)} />
        <main>
          <Body route={route} wide={false} />
        </main>
        <BottomSheet label="보드 탐색" isOpen={sheet} onOpenChange={setSheet}>
          <div className="sheetnav">
            <b className="sheeth">보드 탐색</b>
            <Rail open={route.group} labeled />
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
      topNav={<TopBar route={route} />}
      sideNav={
        <div className="double">
          <Rail open={route.group} />
          {folded ? null : <TabsNav route={route} onFold={() => setFolded(true)} />}
        </div>
      }
    >
      <PageBar route={route} folded={folded} onUnfold={() => setFolded(false)} />
      <Body route={route} wide={wide} />
    </AppShell>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
