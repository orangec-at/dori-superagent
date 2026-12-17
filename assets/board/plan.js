// The 계획 tab (board-plan-html.ts): drag a project's name to reorder (a phone holds it first, a mouse drags at
// once), and swipe the table sideways for the previous or next week. Without this script the ▲▼ buttons and the
// week links do the same.
(() => {
  const table = document.querySelector(".plt");
  if (!table) return;
  const rows = () => [...table.querySelectorAll("tr[data-id]")];
  let drag = null;
  let timer = 0;
  let moved = false;
  const begin = (tr) => {
    drag = { tr, from: rows().indexOf(tr) };
    tr.classList.add("drag");
    navigator.vibrate?.(20);
  };
  const over = (y) => {
    const list = rows();
    let to = list.length - 1;
    for (const [i, r] of list.entries()) {
      const box = r.getBoundingClientRect();
      if (y < box.top + box.height / 2) {
        to = i;
        break;
      }
    }
    const at = list[to];
    if (at && at !== drag.tr) at.parentNode.insertBefore(drag.tr, list.indexOf(drag.tr) < to ? at.nextSibling : at);
  };
  const end = async () => {
    clearTimeout(timer);
    if (!drag) return;
    const { tr, from } = drag;
    drag = null;
    moved = true;
    const to = rows().indexOf(tr);
    if (to === from) {
      tr.classList.remove("drag");
      return;
    }
    const body = new URLSearchParams({
      csrf: table.dataset.csrf ?? "",
      action: "move",
      id: tr.dataset.id ?? "",
      to: String(to),
      w: table.dataset.w ?? "0",
    });
    const res = await fetch("/plan", { method: "POST", body, credentials: "same-origin" }).catch(() => null);
    if (!res?.ok) alert("순서를 저장하지 못했어요. 화면을 새로 고칠게요.");
    location.reload();
  };
  for (const name of table.querySelectorAll("tr[data-id] td.n")) {
    const tr = name.parentElement;
    name.addEventListener("dragstart", (e) => e.preventDefault());
    name.addEventListener("pointerdown", (e) => {
      if (!table.dataset.csrf || e.target.closest(".pud")) return;
      moved = false;
      const x0 = e.clientX;
      const y0 = e.clientY;
      if (e.pointerType === "mouse") {
        const move = (m) => {
          if (!drag && Math.abs(m.clientY - y0) > 6) begin(tr);
          if (drag) over(m.clientY);
        };
        const up = () => {
          removeEventListener("pointermove", move);
          removeEventListener("pointerup", up);
          removeEventListener("pointercancel", up);
          end();
        };
        addEventListener("pointermove", move);
        addEventListener("pointerup", up);
        addEventListener("pointercancel", up);
        return;
      }
      timer = setTimeout(() => begin(tr), 450);
      const cancel = (m) => {
        if (!drag && Math.hypot(m.touches[0].clientX - x0, m.touches[0].clientY - y0) > 8) clearTimeout(timer);
      };
      const done = () => {
        name.removeEventListener("touchmove", cancel);
        name.removeEventListener("touchend", done);
        name.removeEventListener("touchcancel", done);
      };
      name.addEventListener("touchmove", cancel, { passive: true });
      name.addEventListener("touchend", done);
      name.addEventListener("touchcancel", done);
    });
    name.addEventListener("click", (e) => {
      if (moved) e.preventDefault();
    });
    name.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  addEventListener(
    "touchmove",
    (e) => {
      if (!drag) return;
      e.preventDefault();
      over(e.touches[0].clientY);
    },
    { passive: false },
  );
  addEventListener("touchend", end);
  addEventListener("touchcancel", end);
  let start = null;
  table.addEventListener(
    "touchstart",
    (e) => {
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    { passive: true },
  );
  table.addEventListener("touchend", (e) => {
    if (!start || drag) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    start = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2) return;
    const link = document.querySelector(`.plh a[data-swipe="${dx < 0 ? "next" : "prev"}"]`);
    if (link) location.href = link.href;
  });
})();
