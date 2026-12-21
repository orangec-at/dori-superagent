// An HTML document's sandboxed frame or an ```openui block's (src/doc-frame.ts) posts its height; the frame it came
// from is set to it. An HTML document's frame also posts {doriDocAnchor: y} when an in-page #anchor is clicked: the
// frame is as tall as its page, so the board scrolls to that place instead, under any bar stuck over the top.
// Only a frame on this page speaks (event.source), and an HTML document's only from its sandbox's opaque origin.
addEventListener("message", (e) => {
  const f = [...document.querySelectorAll("iframe.hframe, iframe.oui")].find((f) => f.contentWindow === e.source);
  if (!f) return;
  const h = Number(e.data?.doriDocHeight);
  if (h > 0 && h < 1e6) f.style.height = `${h}px`;
  const y = e.data?.doriDocAnchor;
  if (f.classList.contains("hframe") && e.origin === "null" && typeof y === "number" && y >= 0 && y < 1e6)
    scrollToAnchor(f, y);
});

/** The frame's nearest scrolling box, or the page's. */
function scroller(f) {
  for (let p = f.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/** The bottom of the sticky or fixed bars (not the frame's own boxes) over the top of the view that starts at `top`. */
function covered(f, top) {
  const r = f.getBoundingClientRect();
  const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
  let y = top;
  for (let i = 0; i < 4; i++) {
    let bar = null;
    for (let el = document.elementFromPoint(x, y + 1); el && !bar; el = el.parentElement) {
      const pos = getComputedStyle(el).position;
      if ((pos === "sticky" || pos === "fixed") && !el.contains(f)) bar = el;
    }
    const bottom = bar?.getBoundingClientRect().bottom ?? y;
    if (bottom <= y) break;
    y = bottom;
  }
  return y - top;
}

function scrollToAnchor(f, y) {
  const box = scroller(f);
  const top = box ? box.getBoundingClientRect().top : 0;
  const by = f.getBoundingClientRect().top - top + y - covered(f, top);
  (box ?? window).scrollBy({ top: by, behavior: "smooth" });
}
