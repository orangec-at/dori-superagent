import { t, n, s, w, e, i, z, m } from "./chunk-zb0fhxk1.js";
import { Te, Me, it } from "./main-bj11fwwd.js";
s();
var I = {
  wrapperInline: { k1xSpc: "xt0psk2", $$css: !0 },
  hoverIndication: { kMnn75: "xujl8zx", kmVMDM: "xev0dqp", k1TLXF: "xycaml9", kcSHmL: "xrys4gj", $$css: !0 },
};
function U(r) {
  return typeof r === "string" || typeof r === "number";
}
function S(...r) {
  let o = new Set(r.flatMap((l) => (l == null ? [] : l.split(/\s+/).filter(Boolean))));
  return o.size > 0 ? [...o].join(" ") : void 0;
}
function C(r) {
  if (r.hasAttribute("aria-labelledby")) return null;
  let o = r.getAttribute("aria-label");
  if (o != null && o.trim() !== "") return o.trim();
  return it(r);
}
function h(r, o) {
  let l = o?.trim() ?? "";
  return l !== "" && l === C(r);
}
function D(r, o) {
  if (o == null) r.removeAttribute("aria-describedby");
  else r.setAttribute("aria-describedby", o);
}
function Yn({
  children: r,
  anchorRef: o,
  content: l,
  placement: v = "above",
  alignment: A = "center",
  delay: p = 200,
  hideDelay: d = 0,
  focusTrigger: M = "auto",
  touchTrigger: L = "auto",
  isEnabled: F = !0,
  onOpenChange: y,
  hasHoverIndication: k = "auto",
  isOpen: H,
  isDefaultOpen: N,
  maxWidth: V,
}) {
  let B = n(null),
    x = r != null ? U(r) : !1,
    T = typeof l === "string" || typeof l === "number" ? String(l) : null,
    _ = k === !0 || (k === "auto" && x),
    q = t(() => {
      y?.(!0);
    }, [y]),
    E = t(() => {
      y?.(!1);
    }, [y]),
    u = Me({
      placement: v,
      alignment: A,
      delay: p,
      hideDelay: d,
      focusTrigger: M,
      touchTrigger: L,
      isEnabled: F,
      isOpen: H,
      isDefaultOpen: N,
      maxWidth: V,
      onShow: q,
      onHide: E,
    });
  if (
    (m(() => {
      if (!o) return;
      let b = (c) => {
          u.ref(c);
          let g = c.getAttribute("aria-describedby");
          if (!h(c, T)) D(c, S(g, u.describedBy));
          return () => {
            if ((u.ref(null), g)) c.setAttribute("aria-describedby", g);
            else c.removeAttribute("aria-describedby");
          };
        },
        a = o.current;
      if (a) return b(a);
      let f,
        j = !1;
      return (
        queueMicrotask(() => {
          if (j) return;
          let c = o.current;
          if (c) f = b(c);
        }),
        () => {
          (j = !0), f?.();
        }
      );
    }, [o, T, u.ref, u.describedBy]),
    m(() => {
      if (o) return;
      if (x) return;
      let b = B.current;
      if (!b) return;
      let a = b.firstElementChild;
      if (!a) return;
      u.ref(a);
      let f = a.getAttribute("aria-describedby");
      if (!h(a, T)) D(a, S(f, u.describedBy));
      return () => {
        if ((u.ref(null), f)) a.setAttribute("aria-describedby", f);
        else a.removeAttribute("aria-describedby");
      };
    }, [o, T, x, u.ref, u.describedBy]),
    o && r == null)
  )
    return e(w, { children: u.renderTooltip(l) });
  if (x)
    return i(w, {
      children: [
        e("span", {
          ref: u.ref,
          tabIndex: 0,
          "aria-describedby": u.describedBy || void 0,
          ...z.focusVisible(I.wrapperInline, _ && I.hoverIndication),
          children: r,
        }),
        u.renderTooltip(l),
      ],
    });
  return i(w, { children: [e("div", { ref: B, ...{ className: "xjp7ctv" }, children: r }), u.renderTooltip(l)] });
}
Yn.displayName = "Tooltip";
function Mn(r) {
  return e(Te, { value: !1, children: e(O, { ...r }) });
}
function O({ anchorRef: r, content: o, placement: l = "above", isOpen: v, onHide: A }) {
  let p = Me({ placement: l, isOpen: v, onHide: A }),
    d = p.ref;
  return (
    m(() => {
      d(r.current);
    }),
    m(
      () => () => {
        d(null);
      },
      [d],
    ),
    p.renderTooltip(o)
  );
}
export { Yn, Mn };
