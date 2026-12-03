// The 문서 tab's diagrams: each <pre class="mermaid"> (a ```mermaid fence, its source as text) is drawn by the board's
// own mermaid bundle (assets/board/vendor), loaded before this script only on a document that has one. It runs once,
// explicitly, in strict mode (no script or click handler in a diagram), in the dark theme unless the system is light,
// as the board's colors are. A diagram keeps its natural width and its box scrolls sideways on a phone; a block that
// cannot be drawn keeps its source text with a short note under it.
(async () => {
  const mermaid = globalThis.mermaid;
  const blocks = [...document.querySelectorAll(".md pre.mermaid")];
  if (!mermaid || blocks.length === 0) return;
  const light = matchMedia("(prefers-color-scheme: light)").matches;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: light ? "default" : "dark",
    fontFamily: getComputedStyle(document.body).fontFamily,
  });
  let n = 0;
  for (const pre of blocks) {
    const id = `mmd-${n++}`;
    try {
      const { svg } = await mermaid.render(id, pre.textContent ?? "");
      pre.innerHTML = svg;
      const box = pre.querySelector("svg");
      const width = box?.viewBox.baseVal?.width;
      // mermaid shrinks a diagram to the column, which leaves a wide one unreadable on a phone: draw it at its own size.
      if (box && width) {
        box.style.maxWidth = "none";
        box.setAttribute("width", String(Math.ceil(width)));
      }
      pre.classList.add("drawn");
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
