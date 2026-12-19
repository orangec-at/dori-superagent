import { wn } from "./main-bj11fwwd.js";
import { Mn } from "./chunk-003aq2b4.js";
function s(t) {
  let e = t.clientWidth || (t instanceof HTMLElement ? t.offsetWidth : 0);
  return e > 0 && t.scrollWidth > e;
}
function u(t) {
  let e = t.ownerDocument.defaultView?.getComputedStyle(t);
  return (
    e != null &&
    e.position === "absolute" &&
    ((e.clip !== "" && e.clip !== "auto") || (e.clipPath !== "" && e.clipPath !== "none"))
  );
}
var a =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="combobox"], [role="listbox"], [role="searchbox"], [role="spinbutton"], [role="slider"], [role="textbox"]';
function c(t) {
  return t.closest(`[hidden], [aria-hidden="true"], ${a}`) != null || u(t);
}
function d(t) {
  return s(t) || [...t.querySelectorAll("*")].some((e) => !c(e) && s(e));
}
function f(t) {
  let e = "",
    n = (o) => {
      if (o.nodeType === Node.TEXT_NODE) e += o.textContent ?? "";
      else if (o instanceof Element && !c(o)) o.childNodes.forEach(n);
    };
  return (n(t), e.replace(/\s+/g, " ").trim());
}
function p(t) {
  return (t.getAttribute("aria-describedby")?.split(/\s+/) ?? []).some((n) => {
    let o = n === "" ? null : t.ownerDocument.getElementById(n);
    return o != null && (o.closest('[role="tooltip"]') != null || wn(o));
  });
}
function T(t, e, n, o) {
  let l = t.current,
    i = e?.current ?? l;
  if (l == null || i == null || !l.contains(n) || (o && p(l))) return null;
  let r = f(i);
  return r !== "" && d(i) ? r : null;
}
export { Mn as UndescribedTooltip, T as cutTextFor };
