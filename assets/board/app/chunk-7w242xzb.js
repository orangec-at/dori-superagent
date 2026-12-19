import {
  t,
  o,
  B,
  x,
  n,
  r,
  s,
  u,
  w,
  e,
  i,
  Re,
  d,
  p,
  ne,
  S,
  ae,
  L,
  Se,
  ze,
  Pe,
  U,
  we,
  Ee,
  P,
  ln,
  xt,
  je,
  an,
  yt,
} from "./chunk-zb0fhxk1.js";
import {
  M,
  _,
  y,
  lt,
  vt,
  St,
  at,
  En,
  kt,
  qe,
  wt,
  Et,
  Tt,
  Mt,
  Rt,
  Ct,
  Tn,
  At,
  Ot,
  cn,
  H,
  j,
  $t,
  fe,
} from "./main-bj11fwwd.js";
s();
function ge({ isOpen: l, presentation: a }) {
  let [c, f] = r(null),
    g = c;
  if (l && c == null) (g = { value: a }), f(g);
  let v = t(() => f(null), []);
  return { presentation: g == null ? null : g.value, isHeld: g != null, release: v };
}
s();
s();
function Me(l) {
  return l === "display-1" || l === "display-2" || l === "display-3";
}
var $e = { 1: "h1", 2: "h2", 3: "h3", 4: "h4", 5: "h5", 6: "h6" },
  Ae = 2;
function De(l) {
  let a = typeof l === "number" || typeof l === "string" ? Number(l) : Number.NaN;
  return Number.isInteger(a) && a >= 1 && a <= 6 ? a : Ae;
}
function me({
  level: l,
  type: a,
  weight: c,
  accessibilityLevel: f,
  color: g = "primary",
  display: v = "block",
  maxLines: h = 0,
  hasTruncateTooltip: N = !0,
  wordBreak: te,
  textWrap: X,
  justify: J = "start",
  hasCapsize: K = !1,
  hasStrikethrough: Y = !1,
  xstyle: re,
  className: F,
  style: Q,
  children: E,
  ref: b,
  ...A
}) {
  let I = De(l);
  P(
    "Heading",
    `level must be 1, 2, 3, 4, 5 or 6, but it is ${typeof l === "string" ? JSON.stringify(l) : String(l)}. The heading renders as level ${I}. Pass the outline level, for example <Heading level={2}>.`,
    I !== l,
  );
  let D = $e[I],
    C = f && f !== I ? { "aria-level": f } : {},
    G = te ?? "break-word",
    O = h > 0 || K ? "block" : v,
    k = a && Me(a) ? a : void 0,
    R = Tn({ maxLines: N === !1 ? 0 : h }),
    oe = typeof N === "string" ? N : "above",
    W = h > 0 && N !== !1 && R.isTruncated,
    q = n(null),
    z = At(W, void 0, q),
    se = S(b, R.ref, q),
    ie = h > 1 ? { WebkitLineClamp: h } : void 0;
  return i(w, {
    children: [
      e(D, {
        ref: se,
        ...d(
          p("heading", { level: I, color: g, type: a, weight: c }),
          u(
            lt[cn(g)],
            k ? at[k] : En[I],
            k && St[k],
            c && vt[c],
            h === 1 ? qe.singleLine : h > 1 ? qe.multiLine : kt[O],
            h > 0 && wt[G],
            X && Et[X],
            J !== "start" && Rt[J],
            K && Tt.enabled,
            Y && Mt.strikethrough,
            re,
          ),
          F,
          { ...Q, ...ie },
        ),
        ...C,
        ...A,
        onPointerMove: y(z.onPointerMove, A.onPointerMove),
        onPointerLeave: y(z.onPointerLeave, A.onPointerLeave),
        onPointerDown: y(z.onPointerDown, A.onPointerDown),
        onFocus: y(z.onFocus, A.onFocus),
        onBlur: y(z.onBlur, A.onBlur),
        children: E,
      }),
      W &&
        z.isWanted &&
        e(Ot, {
          anchorRef: q,
          content: e("span", { ...u(Ct.content), children: R.fullText }),
          placement: oe,
          interest: z,
        }),
    ],
  });
}
me.displayName = "Heading";
function ke(l, { isModal: a = !0, entrance: c = l, capMs: f } = {}) {
  if (c == null || typeof c.getAnimations !== "function") return null;
  let g = c.ownerDocument.timeline,
    v = c.getAnimations().filter((N) => He(N, g));
  if (v.length === 0) return null;
  if (!ae(l.ownerDocument.defaultView)) return null;
  let h = Promise.all(v.map(async (N) => N.finished));
  return ln(l, { until: f == null ? h : Promise.race([h, Oe(f)]), scope: a ? "viewport" : "surface", entrance: v });
}
async function Oe(l) {
  await new Promise((a) => {
    setTimeout(a, l);
  });
}
function He(l, a) {
  if (l.playState !== "running" || l.timeline !== a) return !1;
  let c = l.effect?.getComputedTiming().endTime;
  return typeof c === "number" && Number.isFinite(c);
}
var Be = { "@astryx.mobileNav.closeNavigation": "Close navigation", "@astryx.mobileNav.navigation": "Navigation" },
  ye = Be;
M(ye);
var T = {
    dialog: {
      kVAEAm: "xixxii4",
      kogj98: "x1ghz6dp",
      kmVPX3: "x1717udv",
      kMzoRj: "xc342km",
      ksu8eU: "xng3xce",
      ks0D6T: "x1x1rfll",
      kskxy: "x7ab17h",
      kpwlN0: "x10a8y8t",
      kzqmXN: "xn9wirt",
      kZKoxP: "xtdtrs8",
      kWkggS: "xjbqb8w",
      kVQacm: "x7giv3",
      kZeWKH: "xish69e",
      kFalU9: "x1j4r261",
      kI3sdo: "x1a2a7pz",
      k1xSpc: "x1s85apg",
      k1ekBW: "xrgi2yo",
      kIyJzY: "x80gvsz",
      kzIqYQ: "xd00j3c",
      $$css: !0,
    },
    open: { k1xSpc: "x78zum5", $$css: !0 },
    backdrop: {
      kGyWv1: "xnixb3f",
      k5sjJv: "xph5o2a",
      kND0Po: "x167zut7",
      k9an0g: "xft5bk6",
      kb4ib: "x15h3t91",
      kA5Tbj: "x1viac0w",
      $$css: !0,
    },
    backdropOpen: { k5sjJv: "xb3n6bw xxiuuzi", $$css: !0 },
    drawer: {
      kVAEAm: "x10l6tqk",
      k87sOh: "x13vifvy",
      krVfgx: "x1ey2m1c",
      k1xSpc: "x78zum5",
      kXwgrk: "xdt5ytf",
      kWkggS: "x10xzikg",
      kMwMTN: "x1tgivj0",
      kB7OPa: "x9f619",
      kVQacm: "xb3r6kr",
      k1ekBW: "x11xpdln",
      kIyJzY: "x1cfhozu",
      kAMwcw: "xlr8y92",
      kI3sdo: "x1a2a7pz",
      k6CgDc: "xzg1mie",
      $$css: !0,
    },
    drawerStart: {
      kLqNvP: "x1o0tod",
      ke9TFa: "xw8tdv1",
      k8ry5P: "x18b5jzi",
      kBCPoo: "x1gejf6u",
      k3aq6I: "x5i6ehr xttggg",
      $$css: !0,
    },
    drawerStartOpen: { k3aq6I: "xbryuvx x6mt36l x14gflnl", $$css: !0 },
    drawerEnd: {
      kt4wiu: "xtijo5x",
      k2ei4v: "xgbv0en",
      kVhnKS: "x1t7ytsu",
      kGJrpR: "x1j92z86",
      k3aq6I: "xumwmo6 x1df3fe5",
      $$css: !0,
    },
    drawerEndOpen: { k3aq6I: "xbryuvx x1yqmsfc x1lymnkk", $$css: !0 },
    headerText: { keTefX: "x11g1kdw", $$css: !0 },
  },
  We = { kzqmXN: "x5lhr3w", ks0D6T: "x1jrhgas", $$css: !0 },
  Fe = {
    width: (l) => [We, { "--x-width": ((a) => (typeof a === "number" ? a + "px" : a != null ? a : void 0))(`${l}px`) }],
  },
  Ve = 550,
  _e = 0.6;
function Le(l) {
  let a = l
    .split(",")
    .map((c) => {
      let f = c.trim(),
        g = Number.parseFloat(f);
      if (!Number.isFinite(g)) return null;
      return f.endsWith("ms") ? g : f.endsWith("s") ? g * 1000 : null;
    })
    .filter((c) => c !== null);
  return a.length ? Math.min(...a) : null;
}
function Xe(l) {
  let a = L(l) ? 0 : $t,
    c = Le(window.getComputedStyle(l).transitionDuration);
  if (c === null) return a;
  return c <= 0 ? 0 : Math.min(a, c * _e);
}
function he(l, a) {
  l.close();
  let c = a.current;
  if (((a.current = null), !c || c === document.body || !c.isConnected)) return;
  c.focus();
}
function Je({
  isOpen: l,
  onOpenChange: a,
  children: c,
  header: f,
  width: g = 320,
  side: v = "auto",
  label: h,
  "data-testid": N,
  xstyle: te,
  className: X,
  style: J,
  onClick: K,
  id: Y,
  ref: re,
  ...F
}) {
  let Q = _(),
    E = fe(),
    b = l ?? E.isMobileNavOpen,
    A = B(),
    I = E.mobileNavId || A,
    D = x(
      () =>
        a ??
        ((m) => {
          if (m) E.openMobileNav();
          else E.closeMobileNav();
        }),
      [a, E],
    ),
    C = n(null);
  yt(C, b);
  let G = n(null),
    O = n(null),
    k = n(null),
    R = n(null),
    { isHeld: oe, release: W } = ge({ isOpen: b, presentation: !0 });
  an(b);
  let [q, z] = r("end"),
    [se, ie] = r(!1),
    le = b && v === "auto";
  if (!U() && le !== se) {
    if ((ie(le), le)) {
      let m = document.activeElement,
        Ne = m !== null && m !== document.body && !C.current?.contains(m),
        Ce = [I, C.current?.id, Y],
        ue =
          Ne && m
            ? m
            : Array.from(document.querySelectorAll("[aria-controls]")).find((ee) =>
                (ee.getAttribute("aria-controls") ?? "").split(/\s+/).some((V) => V !== "" && Ce.includes(V)),
              );
      if (ue) {
        let ee = ue.getBoundingClientRect(),
          V = ee.left + ee.width / 2,
          xe = window.innerWidth / 2,
          Te = je(ue) ? V > xe : V < xe;
        z(Te ? "start" : "end");
      }
    }
  }
  let ce = v === "auto" ? q : v;
  o(() => {
    let m = C.current;
    if (!m) return;
    if (b) {
      if ((k.current?.(), (k.current = null), !m.open)) (R.current = document.activeElement), m.showModal();
      k.current = ke(m, { entrance: G.current, capMs: Ve });
    } else if (m.open)
      k.current?.(),
        (k.current = null),
        (O.current = setTimeout(() => {
          he(m, R), W();
        }, Xe(m)));
    else W();
    return () => {
      if (O.current) clearTimeout(O.current), (O.current = null);
      k.current?.(), (k.current = null);
    };
  }, [b, W]),
    o(() => {
      let m = C.current;
      return () => {
        if ((k.current?.(), (k.current = null), m?.open)) he(m, R);
      };
    }, []);
  let { shouldDismissOnCloseRequest: de } = Ee({ isActive: b, onDismiss: () => D(!1), getContainer: () => C.current }),
    be = t(
      (m) => {
        if (m.target !== m.currentTarget) return;
        if ((m.preventDefault(), !de())) return;
        D(!1);
      },
      [D, de],
    ),
    ve = t(
      (m) => {
        if (m.target === m.currentTarget) D(!1);
      },
      [D],
    ),
    Z = ce === "start",
    pe = h ?? (typeof f === "string" ? f : Q("@astryx.mobileNav.navigation"));
  return e("dialog", {
    ref: S(re, C),
    id: Y ?? I,
    ...d(
      p("mobile-nav", { side: ce }),
      u(ze.reset, Pe.reset, T.dialog, ne.reset, oe && T.open, T.backdrop, b && T.backdropOpen, te),
      X,
      J,
    ),
    ...F,
    "data-testid": N,
    "aria-label": pe,
    ...Se({ ...F, onClick: y(K, ve) }),
    onCancel: be,
    children: e(xt, {
      dialogRef: C,
      isOpen: b,
      children: e(we, {
        children: e(Re, {
          children: i("div", {
            ref: G,
            tabIndex: -1,
            ...d(
              p("mobile-nav-drawer", { side: ce }),
              u(
                T.drawer,
                Fe.width(g),
                Z && T.drawerStart,
                Z && b && T.drawerStartOpen,
                !Z && T.drawerEnd,
                !Z && b && T.drawerEndOpen,
              ),
            ),
            children: [
              i("div", {
                ...{
                  0: { className: "x78zum5 x6s0dn4 x1qughib x3unnv6 xf314gf x2lah0s x92x3c3 x1q0q8m5 xw8gpjh" },
                  1: { className: "x78zum5 x6s0dn4 x3unnv6 xf314gf x2lah0s x92x3c3 x1q0q8m5 xw8gpjh x13a6bvl" },
                }[!f << 0],
                children: [
                  typeof f === "string" ? e(me, { level: 2, xstyle: T.headerText, children: f }) : (f ?? null),
                  e(j, {
                    variant: "ghost",
                    label: Q("@astryx.mobileNav.closeNavigation"),
                    icon: e(H, { icon: "close", color: "inherit" }),
                    onClick: () => D(!1),
                    isIconOnly: !0,
                  }),
                ],
              }),
              e("nav", {
                "aria-labelledby": F["aria-labelledby"],
                "aria-label": pe,
                ...{ className: "x98rzlu x1odjw0f x6ikm8r xish69e xge0x1e xf314gf xce4md1" },
                children: c,
              }),
            ],
          }),
        }),
      }),
    }),
  });
}
Je.displayName = "MobileNav";
export { $t as MAX_CLOSE_DELAY_MS, Ve as MAX_EXIT_MS, Je as MobileNav, Le as parseShortestDurationMs };
