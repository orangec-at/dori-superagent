import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { failed, useJson } from "./lib.tsx";

/**
 * The 시안판 tab: the 재일 앱 mock-ups (src/board-sian.ts) on one canvas, a row per 기능 and its 판 newest first, each
 * screen's folded and unfolded Fold side by side. One finger (or the mouse) drags it, two fingers or the wheel zoom,
 * and a tap on a picture opens its original; the canvas only ever loads the small previews.
 */

type View = "fold" | "open" | "long" | "one";
type Pic = { p: string; r: string; w: number; h: number; v: View; dp: number | null };
type Tile = { name: string; pics: Pic[]; from?: string };
type Board = { folder: string; title: string; date: string; tiles: Tile[] };
type Row = { key: string; label: string; boards: Board[] };

/** A picture's address with its version, so one rendered again under the same name is read anew. */
const picUrl = (pic: Pic, original = false): string =>
  `/api/v1/sian/pic?p=${encodeURIComponent(pic.p)}&r=${pic.r}${original ? "&s=o" : ""}`;

const SIDE: Record<View, string> = { fold: "접은", open: "펼친", long: "접은·긴", one: "" };
const tagOf = (pic: Pic): string => [SIDE[pic.v], pic.dp].filter(Boolean).join(" ");

/** A picture's width on the canvas, in dp: its named width, else its pixels at the density it was most likely shot. */
const widthOf = (pic: Pic): number =>
  Math.min(pic.dp ?? (pic.w >= 900 ? pic.w / 3 : pic.w >= 600 ? pic.w / 2 : pic.w), 1000);

const GAP = { pic: 12, tile: 36, board: 64, row: 140, pad: 20 };
const LABEL = 260;
const TAG = 34;
const HEAD = 130;

type Placed<T> = T & { x: number; y: number; w: number; h: number };
type Laid = {
  rows: Placed<{
    row: Row;
    boards: Placed<{ board: Board; tiles: Placed<{ tile: Tile; pics: Placed<{ pic: Pic }>[] }>[] }>[];
  }>[];
  w: number;
  h: number;
};

/** Where everything sits on the canvas (dp): rows top to bottom, a row's 판 left to right after its label. */
function layout(rows: Row[]): Laid {
  let y = 0;
  let width = 0;
  const laid = rows.map((row) => {
    let x = LABEL;
    let rowH = 0;
    const boards = row.boards.map((board) => {
      let tx = GAP.pad;
      let boardH = 0;
      const tiles = board.tiles.map((tile) => {
        let px = 0;
        let tileH = 0;
        const pics = tile.pics.map((pic) => {
          const w = widthOf(pic);
          const h = (w * pic.h) / pic.w;
          const placed = { pic, x: px, y: TAG, w, h };
          px += w + GAP.pic;
          tileH = Math.max(tileH, TAG + h);
          return placed;
        });
        const placed = { tile, pics, x: tx, y: HEAD, w: px - GAP.pic, h: tileH };
        tx += placed.w + GAP.tile;
        boardH = Math.max(boardH, HEAD + tileH + GAP.pad);
        return placed;
      });
      const placed = { board, tiles, x, y: 0, w: Math.max(tx - GAP.tile + GAP.pad, 360), h: boardH };
      x += placed.w + GAP.board;
      rowH = Math.max(rowH, boardH);
      return placed;
    });
    const placed = { row, boards, x: 0, y, w: x, h: rowH };
    y += rowH + GAP.row;
    width = Math.max(width, x);
    return placed;
  });
  return { rows: laid, w: width, h: y };
}

type Cam = { x: number; y: number; k: number };
const clampK = (k: number): number => Math.min(4, Math.max(0.04, k));

/** The original of one picture over the board, with the tile's other sides one tap away. */
function Lightbox({
  tile,
  at,
  docked,
  onPick,
  onClose,
}: {
  tile: Tile;
  at: number;
  docked: boolean;
  onPick: (i: number) => void;
  onClose: () => void;
}): ReactNode {
  const pic = tile.pics[at]!;
  const [full, setFull] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <section
      className={docked ? "sbox docked" : "sbox"}
      {...(docked ? {} : { role: "dialog", "aria-modal": true })}
      aria-label={tile.name}
    >
      <div className="sboxbar">
        <b className="sboxname">{tile.name}</b>
        <span className="sboxtabs">
          {tile.pics.map((p, i) => (
            <button key={p.p} type="button" className={i === at ? "schip on" : "schip"} onClick={() => onPick(i)}>
              {tagOf(p) || "원본"}
            </button>
          ))}
        </span>
        <a href={picUrl(pic, true)} target="_blank" rel="noreferrer">
          새 탭
        </a>
        <button type="button" className="schip" onClick={onClose} aria-label="닫기">
          닫기
        </button>
      </div>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: Esc and the 닫기 button close it from the keyboard */}
      <div className="sboxbody" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <button
          type="button"
          className={full ? "sboxpic full" : "sboxpic"}
          aria-label={full ? "화면에 맞추기" : "원본 크기로"}
          onClick={() => setFull((f) => !f)}
        >
          <img key={pic.p} src={picUrl(pic, true)} alt={tile.name} style={{ aspectRatio: `${pic.w} / ${pic.h}` }} />
        </button>
      </div>
    </section>
  );
}

/** The canvas: drag to move, pinch or wheel to zoom about the fingers or the pointer, tap a picture to open it. */
function Canvas({ rows, wide }: { rows: Row[]; wide: boolean }): ReactNode {
  const laid = useMemo(() => layout(rows), [rows]);
  const port = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const cam = useRef<Cam>({ x: 0, y: 0, k: 0.3 });
  const [height, setHeight] = useState(0);
  const [open, setOpen] = useState<{ tile: Tile; at: number } | null>(null);
  const [zoom, setZoom] = useState(0.3);

  const draw = (): void => {
    const { x, y, k } = cam.current;
    if (world.current) world.current.style.transform = `translate(${x}px,${y}px) scale(${k})`;
    if (port.current) {
      port.current.style.backgroundPosition = `${x}px ${y}px`;
      port.current.style.backgroundSize = `${40 * k}px ${40 * k}px`;
    }
    setZoom(k);
  };
  const zoomAt = (px: number, py: number, k: number): void => {
    const c = cam.current;
    const nk = clampK(k);
    cam.current = { k: nk, x: px - ((px - c.x) * nk) / c.k, y: py - ((py - c.y) * nk) / c.k };
  };
  const goRow = (i: number): void => {
    const r = laid.rows[i];
    const el = port.current;
    if (!r || !el) return;
    const b = r.boards[0];
    const t = b?.tiles[0];
    const p = t?.pics[0];
    if (el.clientWidth < 700 && b && t && p) {
      // A phone or a folded Fold: the row's first picture fills the width, its 판's title just above it.
      const k = clampK((el.clientWidth - 32) / p.w);
      cam.current = { k, x: 16 - (r.x + b.x + t.x + p.x) * k, y: 12 - r.y * k };
    } else {
      const k = clampK(Math.min(0.9, (el.clientHeight - 40) / r.h));
      cam.current = { k, x: 16 - r.x * k, y: 20 - r.y * k };
    }
    draw();
  };

  // The canvas fills the page under the bars, whatever their height on this device.
  useLayoutEffect(() => {
    const fit = (): void => setHeight(Math.max(240, innerHeight - (port.current?.getBoundingClientRect().top ?? 0)));
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the first row is framed once, when the canvas has its size
  useEffect(() => {
    if (height) goRow(0);
  }, [height > 0, laid]);

  // A wheel turn zooms about the pointer; React's wheel listener is passive, so the page would scroll instead.
  useEffect(() => {
    const el = port.current;
    if (!el) return;
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, cam.current.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
      draw();
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  const points = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const local = (e: React.PointerEvent): { x: number; y: number } => {
    const r = port.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pair = (): [{ x: number; y: number }, number] | null => {
    const [a, b] = [...points.current.values()];
    return a && b ? [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, Math.hypot(a.x - b.x, a.y - b.y)] : null;
  };
  const down = (e: React.PointerEvent): void => {
    if ((e.target as Element).closest("button")) return;
    port.current!.setPointerCapture(e.pointerId);
    points.current.set(e.pointerId, local(e));
    if (points.current.size === 1) moved.current = 0;
  };
  const move = (e: React.PointerEvent): void => {
    const was = points.current.get(e.pointerId);
    if (!was) return;
    const before = pair();
    const now = local(e);
    points.current.set(e.pointerId, now);
    moved.current += Math.hypot(now.x - was.x, now.y - was.y);
    const after = pair();
    if (before && after) {
      zoomAt(before[0].x, before[0].y, (cam.current.k * after[1]) / Math.max(1, before[1]));
      cam.current.x += after[0].x - before[0].x;
      cam.current.y += after[0].y - before[0].y;
    } else if (points.current.size === 1) {
      cam.current.x += now.x - was.x;
      cam.current.y += now.y - was.y;
    }
    draw();
  };
  const up = (e: React.PointerEvent): void => {
    const single = points.current.size === 1;
    points.current.delete(e.pointerId);
    if (!single || moved.current > 8) return;
    const hit = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>(
      "[data-tile]",
    );
    if (!hit) return;
    const [ri, bi, ti, pi] = hit.dataset["tile"]!.split(".").map(Number) as [number, number, number, number];
    const tile = laid.rows[ri]?.boards[bi]?.tiles[ti]?.tile;
    if (tile) setOpen({ tile, at: pi });
  };
  const step = (f: number): void => {
    const el = port.current!;
    zoomAt(el.clientWidth / 2, el.clientHeight / 2, cam.current.k * f);
    draw();
  };

  return (
    <div className="sian">
      <div className="sianbar">
        {laid.rows.map((r, i) => (
          <button key={r.row.key} type="button" className="schip" onClick={() => goRow(i)}>
            {r.row.label}
          </button>
        ))}
      </div>
      <div className="sianmain" style={{ height }}>
        <div
          ref={port}
          className="sianport"
          style={{ height }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={(e) => points.current.delete(e.pointerId)}
        >
          <div ref={world} className="sianworld" style={{ width: laid.w, height: laid.h }}>
            {laid.rows.map((r, ri) => (
              <section key={r.row.key} className="srow" style={{ left: r.x, top: r.y, height: r.h }}>
                <h2 style={{ width: LABEL - 40 }}>{r.row.label}</h2>
                {r.boards.map((b, bi) => (
                  <article
                    key={b.board.folder || "now"}
                    className="sboard"
                    style={{ left: b.x, width: b.w, height: b.h }}
                  >
                    <header>
                      <b className="sbtitle">{b.board.title}</b>
                      <small className="sbsub">
                        {[b.board.title === b.board.folder ? "" : b.board.folder || "지금 앱", b.board.date]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </header>
                    {b.tiles.map((t, ti) => (
                      <figure
                        key={`${t.tile.from ?? ""}/${t.tile.name}`}
                        className={open?.tile === t.tile ? "on" : ""}
                        style={{ left: t.x, top: t.y, width: t.w, height: t.h }}
                      >
                        <figcaption>
                          {t.tile.from ? `${t.tile.from.replace(/^sf-/, "")} · ${t.tile.name}` : t.tile.name}
                        </figcaption>
                        {t.pics.map((p, pi) => (
                          <div
                            key={p.pic.p}
                            className="spic"
                            data-tile={`${ri}.${bi}.${ti}.${pi}`}
                            style={{ left: p.x, top: p.y, width: p.w, height: p.h }}
                          >
                            {tagOf(p.pic) ? <i>{tagOf(p.pic)}</i> : null}
                            <img src={picUrl(p.pic)} alt="" loading="lazy" decoding="async" draggable={false} />
                          </div>
                        ))}
                      </figure>
                    ))}
                  </article>
                ))}
              </section>
            ))}
          </div>
          <div className="sianzoom">
            <button type="button" className="schip szbtn" onClick={() => step(1 / 1.4)} aria-label="축소">
              −
            </button>
            <span className="szval">{Math.round(zoom * 100)}%</span>
            <button type="button" className="schip szbtn" onClick={() => step(1.4)} aria-label="확대">
              +
            </button>
          </div>
        </div>
        {open ? (
          <Lightbox
            tile={open.tile}
            at={open.at}
            docked={wide}
            onPick={(at) => setOpen({ ...open, at })}
            onClose={() => setOpen(null)}
          />
        ) : null}
      </div>
    </div>
  );
}

export function SianTab({ wide }: { wide: boolean }): ReactNode {
  const got = useJson<{ rows: Row[] }>("/api/v1/sian");
  if (!got || !("data" in got)) return failed(got);
  if (got.data.rows.length === 0) return <p className="muted pad">아직 재일 앱 시안이 없어요.</p>;
  return <Canvas rows={got.data.rows} wide={wide} />;
}
