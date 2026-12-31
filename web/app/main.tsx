import "./app.css";
import { AppShell, BottomSheet, Button, IconButton, SideNav, SideNavItem } from "@astryxdesign/core";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { TopBar } from "./chrome.tsx";
import { type Area, AreaChips, filedAs, useDocArea } from "./doc-areas.tsx";
import { Icon, tabIcon } from "./icons.tsx";
import { failed, go, type Loaded, Split, useJson, useWide } from "./lib.tsx";
import { GROUPS, type Group, pathOf, type Route, routeOf } from "./nav.ts";
import { pinNote, pinNoteClass } from "./pin-note.ts";
import { ChanTab, MapTab, VaultTab } from "./tabs-drawn.tsx";
import { LiveTab, OfficeTab } from "./tabs-live.tsx";
import { LedgerTab, MachinesTab, TimelineTab } from "./tabs-files.tsx";
import { BacklogTab, CoupasTab, IdeasTab, PlanTab, SheetsTab } from "./tabs-pile.tsx";
import { ListTab, MissionTab, ProjTab } from "./tabs-run.tsx";
import { SianTab } from "./tabs-sian.tsx";
import { AsksTab, WorkTab } from "./tabs-talk.tsx";

type DocMeta = {
  id: string;
  title: string;
  date: string;
  project?: string;
  areas?: string[];
  summary?: string;
  pinned?: boolean;
};
/** The list arrives pinned documents first (src/doc-pins.ts); `rev` and `csrf` go with a pin. */
type DocList = { list: DocMeta[]; areas: Area[]; projects: string[]; rev: number; csrf: string };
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

/**
 * The rail: one icon per group; `labeled` (the phone's sheet) puts the group's name under it. The open group's icon
 * pressed again calls `onAgain` (the tab list folds or comes back), as an editor's activity bar does.
 */
function Rail({ open, labeled = false, onAgain }: { open: Group; labeled?: boolean; onAgain?: () => void }): ReactNode {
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
          onClick={() => (g === open && onAgain ? onAgain() : go(pathOf(g.key, g.tabs[0][0])))}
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

/** The tab list folds away whole (0px): the page's own bar, or the open group's rail icon, brings it back. */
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

/**
 * The 문서 tab's document list folds away too, from the button at the top bar's left end or the `[` key (as Linear and
 * Notion do), while `keys` is on; the choice is kept like the tab list's.
 */
const DOC_FOLD_KEY = "board-app-docs";
const flipDocFold = (f: boolean): boolean => {
  localStorage.setItem(DOC_FOLD_KEY, f ? "0" : "1");
  return !f;
};
function useDocFold(keys: boolean): [boolean, () => void] {
  const [folded, setFolded] = useState(() => localStorage.getItem(DOC_FOLD_KEY) === "1");
  useEffect(() => {
    if (!keys) return;
    const key = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "[" || e.ctrlKey || e.metaKey || e.altKey || t?.closest("input, textarea, [contenteditable]"))
        return;
      setFolded(flipDocFold);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [keys]);
  return [folded, () => setFolded(flipDocFold)];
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

/**
 * The 문서 tab's list and its pins, held by the shell while that tab is open (`on`): the rows and the top bar's pin
 * button work on the same one. `got` is the last read, `data` the last list that arrived.
 */
type DocPins = {
  got: Loaded<DocList>;
  data: DocList | null;
  note: string;
  pin: (id: string, on: boolean) => Promise<void>;
};
function useDocPins(on: boolean, item: string | null): DocPins {
  const [again, setAgain] = useState(0);
  const got = useJson<DocList>(on ? "/api/v1/docs" : null, 0, again);
  // A read again after a pin that fails (no network) keeps the last list on screen, with its pins to press again.
  const last = useRef<DocList | null>(null);
  if (!on) last.current = null;
  else if (got && "data" in got) last.current = got.data;
  const data = last.current;
  // A pin or its undo, then the list read again (a fresh token and the pins as they are now); a refusal or no network
  // says so above the list or the open document, and the same press can be tried again. The note belongs to the place
  // it was pressed in: moving on clears it, and an answer that lands after that says nothing.
  const [note, setNote] = useState("");
  const at = on ? `docs/${item ?? ""}` : null;
  const place = useRef(at);
  useEffect(() => {
    place.current = at;
    return () => setNote("");
  }, [at]);
  const pin = async (id: string, pinned: boolean): Promise<void> => {
    if (!data) return;
    const body = new URLSearchParams({ csrf: data.csrf, id, on: pinned ? "1" : "0", rev: String(data.rev) });
    const r = await fetch("/api/v1/docs/pin", { method: "POST", body, cache: "no-store" }).catch(() => null);
    if (place.current === at) setNote(r?.ok ? "" : pinNote(r?.status ?? 0));
    setAgain((n) => n + 1);
  };
  return { got, data, note, pin };
}

/**
 * Where the list is not beside the document (a phone, a fold), the open document's two buttons in the top bar: ← 목록 at
 * its left end and the pin at its right end (a row shows the pin only once it is pinned). A phone has room for the icons.
 */
function docButtons(id: string, { data, pin }: DocPins, phone: boolean): { lead: ReactNode; tail: ReactNode } {
  const back = (): void => go(pathOf("log", "docs"));
  const here = data?.list.find((d) => d.id === id);
  const pinIcon = <Icon name="pin" size={phone ? 20 : 16} filled={Boolean(here?.pinned)} />;
  const pinLabel = here?.pinned ? "고정됨" : "고정";
  const flip = (): Promise<void> | undefined => here && pin(id, !here.pinned);
  if (phone)
    return {
      lead: <IconButton className="hb" label="목록" icon={<Icon name="back" />} variant="ghost" onClick={back} />,
      tail: here ? (
        <IconButton className="hb" label={pinLabel} icon={pinIcon} variant="ghost" clickAction={flip} />
      ) : null,
    };
  return {
    lead: <Button className="hb" label="← 목록" variant="secondary" onClick={back} />,
    tail: here ? (
      <Button className="hb" label={pinLabel} icon={pinIcon} variant="secondary" clickAction={flip} />
    ) : null,
  };
}

/**
 * What the shell hands the 문서 tab: the open document (read once, its title shown in the top bar, so the page drops its
 * own title block), the list with its pins, and whether the list is folded.
 */
type DocsView = { open: Loaded<DocOpen>; pins: DocPins; folded: boolean };

function DocsTab({ route, wide, view }: { route: Route; wide: boolean; view: DocsView }): ReactNode {
  const { open, folded } = view;
  const { got, data, note, pin } = view.pins;
  const doc = open && "data" in open ? open.data : null;
  const areas = data?.areas ?? [];
  const [area, pickArea] = useDocArea(areas);
  const article = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (doc) void loadScripts(doc.scripts).then(() => article.current && globalThis.boardDoc?.mount?.(article.current));
  }, [doc]);
  const notice = note ? (
    <p className={pinNoteClass(wide, route.item)} role="status">
      {note}
    </p>
  ) : null;
  const row = (d: DocMeta): ReactNode => {
    const filed = filedAs(areas, d);
    return (
      <div key={d.id} className="dpin">
        <a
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
            {filed ? ` · ${filed}` : ""}
          </span>
          {d.summary ? <em>{d.summary}</em> : null}
        </a>
        <span className={d.pinned ? "pinb on" : "pinb"}>
          <IconButton
            label={d.pinned ? "고정 해제" : "맨 위에 고정"}
            tooltip={d.pinned ? "고정 해제" : "맨 위에 고정"}
            icon={<Icon name="pin" size={16} filled={Boolean(d.pinned)} />}
            variant="ghost"
            size="sm"
            clickAction={() => pin(d.id, !d.pinned)}
          />
        </span>
      </div>
    );
  };
  // No chips on a board whose documents have no areas: there every one but 전체 would be empty.
  const chips = data?.list.some((d) => d.areas) ? (
    <AreaChips areas={areas} list={data.list} at={area} onPick={pickArea} />
  ) : null;
  const shown = data?.list.filter((d) => !chips || !area || d.areas?.includes(area)) ?? [];
  const pinned = shown.filter((d) => d.pinned);
  const list = (
    <div className="dlist">
      {wide ? chips : null}
      {notice}
      {data ? (
        <>
          {pinned.length ? (
            <>
              <span className="dd dpinh">
                <Icon name="pin" size={13} filled />
                고정
              </span>
              {pinned.map(row)}
              <hr className="dpinr" />
            </>
          ) : null}
          {shown.filter((d) => !d.pinned).map(row)}
          {area && !shown.length ? <p className="muted pad">이 갈래에는 아직 문서가 없어요.</p> : null}
        </>
      ) : (
        failed(got)
      )}
    </div>
  );
  const body = !route.item ? (
    <p className="muted pad">문서를 고르면 여기서 읽어요.</p>
  ) : !doc ? (
    failed(open)
  ) : "frame" in doc ? (
    <article className="md hd">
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
    <div ref={article} className="titled" dangerouslySetInnerHTML={{ __html: doc.html }} />
  );
  if (!wide && route.item)
    return (
      <>
        {notice}
        {body}
      </>
    );
  if (!wide)
    return (
      <>
        {chips}
        {list}
      </>
    );
  return (
    <Split className="docs" side={folded ? null : list}>
      <div className="reader">{body}</div>
    </Split>
  );
}

function Body({ route, wide, docs }: { route: Route; wide: boolean; docs: DocsView }): ReactNode {
  if (route.tab === "docs") return <DocsTab route={route} wide={wide} view={docs} />;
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
  const split = route.tab === "docs" && wide;
  const [docFolded, toggleDocs] = useDocFold(split);
  const open = useJson<DocOpen>(
    route.tab === "docs" && route.item ? `/api/v1/docs/${encodeURIComponent(route.item)}` : null,
  );
  const pins = useDocPins(route.tab === "docs", route.item);
  const docs: DocsView = { open, pins, folded: docFolded };
  const title = open && "data" in open ? open.data.title : undefined;
  const buttons = route.tab === "docs" && route.item && !wide ? docButtons(route.item, pins, phone) : {};
  if (phone)
    return (
      <div className="phone">
        <TopBar
          route={route}
          onMenu={() => setSheet(true)}
          {...(route.tab === "docs" && route.item ? { title: title ?? "문서" } : {})}
          {...buttons}
        />
        <PageBar route={route} folded={false} onUnfold={() => setSheet(true)} />
        <main>
          <Body route={route} wide={false} docs={docs} />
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
      topNav={
        <TopBar
          route={route}
          {...(title ? { title } : {})}
          {...buttons}
          {...(split
            ? {
                lead: (
                  <IconButton
                    label={docFolded ? "문서 목록 펼치기" : "문서 목록 접기"}
                    tooltip={`${docFolded ? "문서 목록 펼치기" : "문서 목록 접기"} [`}
                    icon={<Icon name={docFolded ? "unfold" : "fold"} size={20} />}
                    variant="ghost"
                    onClick={toggleDocs}
                  />
                ),
              }
            : {})}
        />
      }
      sideNav={
        <div className="double">
          <Rail open={route.group} onAgain={() => setFolded(!folded)} />
          {folded ? null : <TabsNav route={route} onFold={() => setFolded(true)} />}
        </div>
      }
    >
      {route.tab === "docs" ? null : <PageBar route={route} folded={folded} onUnfold={() => setFolded(false)} />}
      <Body route={route} wide={wide} docs={docs} />
    </AppShell>
  );
}

// The service worker (assets/board/sw.js, caches nothing) an installed board opens through.
navigator.serviceWorker?.register("/sw.js").catch((e) => console.warn("service worker not registered", e));
createRoot(document.getElementById("root")!).render(<App />);
