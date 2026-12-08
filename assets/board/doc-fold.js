// The 문서 tab's « button folds the document list away on a wide screen so the document takes the whole width; the
// choice is kept in localStorage. Loaded in place inside the pane, so a folded list is folded before the first paint.
(() => {
  const KEY = "dori.docs.fold";
  const app = document.querySelector(".app");
  if (!app) return;
  let on = false;
  try {
    on = localStorage.getItem(KEY) === "1";
  } catch {
    // no localStorage: the list starts open and the button still folds it for this page
  }
  const show = () => {
    app.classList.toggle("fold", on);
    for (const b of document.querySelectorAll(".dfold")) {
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", on ? "목록 펼치기" : "목록 접기");
      b.textContent = on ? "»" : "«";
    }
  };
  show();
  addEventListener("DOMContentLoaded", show);
  addEventListener("click", (e) => {
    if (!(e.target instanceof Element) || !e.target.closest(".dfold")) return;
    on = !on;
    show();
    try {
      localStorage.setItem(KEY, on ? "1" : "0");
    } catch {
      // not remembered; this page still shows the change
    }
  });
})();
