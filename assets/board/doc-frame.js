// An HTML document's sandboxed frame or an ```openui block's (src/doc-frame.ts) posts its height; the frame it came
// from is set to it.
addEventListener("message", (e) => {
  const h = Number(e.data?.doriDocHeight);
  if (!(h > 0 && h < 1e6)) return;
  for (const f of document.querySelectorAll("iframe.hframe, iframe.oui"))
    if (f.contentWindow === e.source) f.style.height = `${h}px`;
});
