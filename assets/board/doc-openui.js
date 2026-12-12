// A ```openui block's sandboxed frame (src/doc-frame.ts): the OpenUI Lang source in #oui-src is drawn by the board's
// own OpenUI bundle (assets/board/vendor), loaded just before this script. Once drawn the source text hides; a block
// that cannot be drawn (no bundle, a parse or render error, nothing drawn) keeps its source with a short note. The
// frame posts its height so the board sets it (assets/board/doc-frame.js). It is drawn in the board's colors on a
// clear background, so it takes the light or dark the operator pinned on the board (assets/board/board.js).
(() => {
  addEventListener("message", (e) => {
    if (e.source !== parent || !e.data || !("doriTheme" in e.data)) return;
    const t = e.data.doriTheme;
    const html = document.documentElement;
    // data-openui-theme: the OpenUI stylesheet's own switch for its component colors.
    if (t === "light" || t === "dark") html.dataset.theme = html.dataset.openuiTheme = t;
    else {
      delete html.dataset.theme;
      delete html.dataset.openuiTheme;
    }
  });
  parent.postMessage({ doriThemeAsk: true }, "*");
  const post = () => parent.postMessage({ doriDocHeight: Math.ceil(document.documentElement.scrollHeight) }, "*");
  new ResizeObserver(post).observe(document.documentElement);
  const fail = (why) => {
    document.body.classList.remove("drawn");
    document.querySelector(".err").hidden = false;
    console.warn("openui", why);
  };
  const ui = globalThis.__OpenUI;
  const root = document.getElementById("oui");
  if (!ui) return fail("no bundle");
  let errors = [];
  try {
    const response = JSON.parse(document.getElementById("oui-src").textContent ?? '""');
    ui.createRoot(root).render(
      ui.React.createElement(ui.Renderer, {
        response,
        library: ui.openuiChatLibrary,
        onError: (e) => {
          errors = Array.isArray(e) ? e : [e];
        },
      }),
    );
  } catch (e) {
    return fail(e);
  }
  // React draws on its next frames; judge once it has had them.
  setTimeout(() => {
    if (errors.length > 0 || root.childElementCount === 0) fail(errors.length ? errors : "nothing drawn");
    else document.body.classList.add("drawn");
    post();
  }, 300);
})();
