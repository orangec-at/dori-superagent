import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { framed } from "../src/doc-frame.ts";

type Listener = { type: string; fn: (e: unknown) => void; capture: boolean };

/** A link in the frame's page, enough of one for the prelude's click script. */
class Link {
  target = "";
  rels: string[] = [];
  relList = { add: (r: string) => void this.rels.push(r) };
  constructor(readonly href: string) {}
  closest(): Link {
    return this;
  }
  getAttribute(): string {
    return this.href;
  }
  get protocol(): string {
    return new URL(this.href, "https://doc.test/").protocol;
  }
}

/** The prelude's scripts run over a page whose elements (by id or name) sit at the given tops, scrolled by scrollY. */
function framePage(ids: Record<string, number>, names: Record<string, number> = {}, scrollY = 0) {
  const on: Listener[] = [];
  const posted: unknown[] = [];
  const box = (top: number) => ({ getBoundingClientRect: () => ({ top: top - scrollY }) });
  const document = {
    documentElement: { scrollHeight: 900 },
    getElementById: (k: string) => (k in ids ? box(ids[k]!) : null),
    getElementsByName: (k: string) => (k in names ? [box(names[k]!)] : []),
  };
  const script = framed("<p>x</p>").match(/<script>(.*?)<\/script>/s)![1]!;
  new Function("addEventListener", "Element", "document", "parent", "scrollY", "ResizeObserver", script)(
    (type: string, fn: (e: unknown) => void, capture = false) => on.push({ type, fn, capture }),
    Link,
    document,
    { postMessage: (m: unknown, to: string) => void posted.push([m, to]) },
    scrollY,
    class {
      observe() {}
    },
  );
  /** A click on `a`, through the capture listeners, the page's own (`page`), then the bubbling ones. */
  const click = (a: Link, page?: (e: { preventDefault(): void }) => void) => {
    const e = {
      target: a,
      defaultPrevented: false,
      preventDefault() {
        e.defaultPrevented = true;
      },
    };
    for (const l of on.filter((l) => l.type === "click" && l.capture)) l.fn(e);
    page?.(e);
    for (const l of on.filter((l) => l.type === "click" && !l.capture)) l.fn(e);
    return e.defaultPrevented;
  };
  return { posted, click };
}

test("an in-page #anchor stays in the frame and posts its target's place in the page to the board instead", () => {
  const { posted, click } = framePage({ s3: 1200, "7x9x": 40, 한: 300 }, { old: 777 }, 500);
  const toc = new Link("#s3");
  expect(click(toc)).toBe(true);
  expect(toc.target).toBe("_self");
  expect(toc.rels).toEqual([]);
  // An id starting with a digit, an encoded one and a name are found too.
  for (const href of ["#7x9x", "#%ED%95%9C", "#old"]) expect(click(new Link(href))).toBe(true);
  expect(posted).toEqual([
    [{ doriDocAnchor: 1200 }, "*"],
    [{ doriDocAnchor: 40 }, "*"],
    [{ doriDocAnchor: 300 }, "*"],
    [{ doriDocAnchor: 777 }, "*"],
  ]);
  posted.length = 0;
  // No target, a bare #, or a click the page's own script already took: nothing is sent and the click goes as it would.
  for (const href of ["#none", "#", "#%E0%A4%A"]) expect(click(new Link(href))).toBe(false);
  expect(click(new Link("#s3"), (e) => e.preventDefault())).toBe(true);
  expect(posted).toEqual([]);
});

test("a javascript: link runs in the frame instead of opening an empty tab; any other link opens one with noopener", () => {
  const { posted, click } = framePage({});
  for (const href of ["javascript:void(0)", " JavaScript:go()"]) {
    const a = new Link(href);
    expect(click(a)).toBe(false);
    expect([a.target, a.rels]).toEqual(["_self", []]);
  }
  const own = Object.assign(new Link("javascript:x()"), { target: "side" });
  click(own);
  expect(own.target).toBe("side");
  const out = new Link("https://x.com/a#b");
  expect(click(out)).toBe(false);
  expect([out.target, out.rels]).toEqual(["", ["noopener"]]);
  expect(posted).toEqual([]);
});

/** assets/board/doc-frame.js over a page with one HTML document frame (top 300) under a 56px sticky bar. */
function boardPage() {
  let onMessage: (e: unknown) => void = () => {};
  const scrolls: unknown[] = [];
  const frameOf = (cls: string) => ({
    contentWindow: { cls },
    style: { height: "" },
    classList: { contains: (c: string) => c === cls },
    parentElement: null,
    getBoundingClientRect: () => ({ top: 300, left: 0, width: 390 }),
  });
  const doc = frameOf("hframe");
  const oui = frameOf("oui");
  const bar = {
    position: "sticky",
    parentElement: null,
    contains: () => false,
    getBoundingClientRect: () => ({ bottom: 56 }),
  };
  const script = readFileSync(join(import.meta.dir, "..", "assets", "board", "doc-frame.js"), "utf8");
  new Function("addEventListener", "document", "getComputedStyle", "innerWidth", "window", script)(
    (_: string, fn: (e: unknown) => void) => {
      onMessage = fn;
    },
    { body: {}, querySelectorAll: () => [doc, oui], elementFromPoint: () => bar },
    (el: { position?: string }) => ({ position: el.position ?? "static", overflowY: "visible" }),
    390,
    { scrollBy: (o: unknown) => void scrolls.push(o) },
  );
  const send = (source: unknown, data: unknown, origin = "null") => onMessage({ source, data, origin });
  return { doc, oui, scrolls, send };
}

test("the board scrolls to an anchor's place below its sticky bar, only for the HTML document frame that sent it", () => {
  const { doc, oui, scrolls, send } = boardPage();
  send(doc.contentWindow, { doriDocAnchor: 1200 });
  expect(scrolls).toEqual([{ top: 300 + 1200 - 56, behavior: "smooth" }]);
  // Another window, an origin that is not the sandbox's, an ```openui frame or a bad place: ignored.
  send({}, { doriDocAnchor: 10 });
  send(doc.contentWindow, { doriDocAnchor: 10 }, "http://127.0.0.1:7401");
  send(oui.contentWindow, { doriDocAnchor: 10 });
  for (const y of ["10", -1, 1e6, Number.NaN]) send(doc.contentWindow, { doriDocAnchor: y });
  expect(scrolls).toHaveLength(1);
  // The height still sizes the frame that sent it, either kind.
  send(oui.contentWindow, { doriDocHeight: 420 });
  send({}, { doriDocHeight: 999 });
  expect([doc.style.height, oui.style.height]).toEqual(["", "420px"]);
});
