// The 문서 tab's two fold buttons: ☰ 메뉴 folds the board's nav column (from 1024px) and « 목록 folds the document list
// (from 768px), each on its own, so the document takes the freed width. Each choice is kept in localStorage on the board
// page itself. Loaded in place inside the pane, so a folded column is folded before the first paint.
(() => {
  const app = document.querySelector(".app");
  if (!app) return;
  const folds = [
    {
      key: "dori.docs.navfold",
      cls: "navfold",
      btn: ".mfold",
      label: "보드 메뉴",
      text: (on) => (on ? "☰ 메뉴 »" : "☰ 메뉴"),
    },
    { key: "dori.docs.fold", cls: "listfold", btn: ".dfold", label: "목록", text: (on) => (on ? "» 목록" : "« 목록") },
  ];
  for (const f of folds) {
    try {
      f.on = localStorage.getItem(f.key) === "1";
    } catch {
      f.on = false; // no localStorage: the column starts open and the button still folds it for this page
    }
  }
  const show = () => {
    for (const f of folds) {
      app.classList.toggle(f.cls, f.on);
      for (const b of document.querySelectorAll(f.btn)) {
        b.setAttribute("aria-pressed", String(f.on));
        b.setAttribute("aria-label", `${f.label} ${f.on ? "펼치기" : "접기"}`);
        b.textContent = f.text(f.on);
      }
    }
  };
  show();
  addEventListener("DOMContentLoaded", show);
  addEventListener("click", (e) => {
    if (!(e.target instanceof Element)) return;
    const f = folds.find((x) => e.target.closest(x.btn));
    if (!f) return;
    f.on = !f.on;
    show();
    try {
      localStorage.setItem(f.key, f.on ? "1" : "0");
    } catch {
      // not remembered; this page still shows the change
    }
  });
})();
