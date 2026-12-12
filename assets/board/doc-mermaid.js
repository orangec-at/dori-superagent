// The 문서 tab's diagrams: each <pre class="mermaid"> (a ```mermaid fence, its source as text) is drawn by the board's
// own mermaid bundle (assets/board/vendor), loaded before this script only on a document that has one. It runs once,
// explicitly, in strict mode (no script or click handler in a diagram), in the board's light or dark: the one pinned
// by the theme button, else the system's (a diagram drawn before the button is tapped changes on the next load). A diagram first fits the column whole; one wider than that opens at its own size on a tap,
// to scroll sideways, and fits again on the next. A block that cannot be drawn keeps its source text with a short note.
(async () => {
  const mermaid = globalThis.mermaid;
  const blocks = [...document.querySelectorAll(".md pre.mermaid")];
  if (!mermaid || blocks.length === 0) return;
  const pinned = document.documentElement.dataset.theme;
  const light = pinned ? pinned === "light" : matchMedia("(prefers-color-scheme: light)").matches;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: light ? "default" : "dark",
    fontFamily: getComputedStyle(document.body).fontFamily,
  });
  const toggle = (pre) => {
    const full = pre.classList.toggle("full");
    pre.setAttribute("aria-expanded", String(full));
    if (!full) pre.scrollLeft = 0;
  };
  let n = 0;
  for (const pre of blocks) {
    const id = `mmd-${n++}`;
    try {
      const { svg } = await mermaid.render(id, pre.textContent ?? "");
      pre.innerHTML = svg;
      pre.classList.add("drawn");
      const width = Math.ceil(pre.querySelector("svg")?.viewBox.baseVal?.width ?? 0);
      if (width <= pre.clientWidth) continue;
      pre.style.setProperty("--w", `${width}px`);
      pre.classList.add("zoom");
      pre.tabIndex = 0;
      pre.setAttribute("role", "button");
      pre.setAttribute("aria-label", "그림 크게 보기");
      pre.setAttribute("aria-expanded", "false");
      pre.addEventListener("click", () => toggle(pre));
      pre.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        toggle(pre);
      });
    } catch (e) {
      document.getElementById(`d${id}`)?.remove();
      const note = document.createElement("p");
      note.className = "mmd-err";
      note.textContent = "그림을 그리지 못했어요";
      pre.after(note);
      console.warn("mermaid", e);
    }
  }
})();
