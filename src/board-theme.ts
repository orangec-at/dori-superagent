/**
 * The board's design tokens in one place, and the parts every tab shares: the list header, the tab bar, chips, buttons
 * and the focus ring. Colors follow the system's light or dark scheme. Tab styles use these names, never a raw value:
 * text sizes --fs-xs 12 / --fs-sm 13.5 / --fs-md 15 (body) / --fs-lg 17, spacing --sp-1..5 (4 8 12 16 24),
 * corners --r-xs 6 / --r-sm 10 / --r 12 (cards) / --r-lg 16 / --r-pill, --sh-1 under a card (none in the dark), --sh-2
 * under a panel that floats, --tap the 44px touch height. Phone first: the tab bar stays on top while a list scrolls.
 * --edge tints the scroll hint at a tab row's cut end (a shadow in light, a glow in dark).
 * --needs-t / --green-t are the needs / green hues as text on a plain surface (darker in the light scheme).
 * The operator can pin light or dark over the system's choice (THEME_SCRIPT sets <html data-theme> before the first paint).
 */
const LIGHT = `--bg:#fbfbfa;--list:#f3f4f3;--panel:#fff;--bubble:#eceeed;--text:#1b2224;--muted:#44525a;
--line:#e1e5e4;--on:#e6eae9;--needs:#b86e00;--blue:#2563eb;--green:#16a34a;--red:#dc2626;--idle:#a3adaf;--link:#1d4ed8;--needs-t:#7a4600;--green-t:#166534;--edge:rgb(0 0 0/.28);
--sh-1:0 1px 2px rgb(16 24 26/.06),0 1px 3px rgb(16 24 26/.04);--sh-2:0 12px 32px rgb(16 24 26/.14)`;

/** `css` scoped to the light scheme: the system's light unless dark is pinned, or light pinned. `sel` follows :root. */
export const whenLight = (sel: string, css: string): string =>
  `@media (prefers-color-scheme:light){:root:not([data-theme=dark])${sel}{${css}}}:root[data-theme=light]${sel}{${css}}`;

/** The saved choice (localStorage, this browser only) put on <html> before anything is drawn; none follows the system. */
export const THEME_SCRIPT =
  "try{var t=localStorage.getItem('board-theme');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t;" +
  "for(var m of document.querySelectorAll('meta[name=theme-color]'))m.content=t==='light'?'#fbfbfa':'#12181a'}" +
  "if(/(?:^|; )board-quotas=/.test(document.cookie))document.documentElement.classList.add('qset')}catch(e){}";
/** The CSP source that lets exactly THEME_SCRIPT run inline. */
export const THEME_SCRIPT_SRC = `'sha256-${new Bun.CryptoHasher("sha256").update(THEME_SCRIPT).digest("base64")}'`;

export const THEME_STYLE = `:root{color-scheme:dark light;--bg:#12181a;--list:#0f1517;--panel:#182226;--bubble:#222d31;--text:#e6ecec;--muted:#8a9a9d;
--line:#233034;--on:#1c282c;--needs:#f5a524;--blue:#5b9cf5;--green:#4ade80;--red:#f87171;--idle:#5d6b6e;--link:#7fb2ff;--needs-t:var(--needs);--green-t:var(--green);--edge:rgb(255 255 255/.6);
--sh-1:0 0 0 transparent;--sh-2:0 12px 32px rgb(0 0 0/.45);--font:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Pretendard","Noto Sans KR",sans-serif;
--mono:ui-monospace,SFMono-Regular,Menlo,monospace;--fs-xs:12px;--fs-sm:13.5px;--fs-md:15px;--fs-lg:17px;
--sp-1:4px;--sp-2:8px;--sp-3:12px;--sp-4:16px;--sp-5:24px;--r-xs:6px;--r-sm:10px;--r:12px;--r-lg:16px;--r-pill:999px;--tap:44px}
${whenLight("", `color-scheme:light;${LIGHT}`)}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--text)}
body{font:var(--fs-md)/1.55 var(--font);-webkit-text-size-adjust:100%}
a{color:var(--link);text-decoration:none}.meta{color:var(--muted);font-size:var(--fs-xs)}
:where(a,button,summary,input,select,textarea,label[for]):focus-visible{outline:2px solid var(--link);outline-offset:2px}
.lh{display:flex;flex-wrap:wrap;align-items:center;gap:var(--sp-1) var(--sp-2);padding:var(--sp-1) 10px 10px}.lact{display:flex;align-items:center;gap:var(--sp-2);margin-left:auto}.lh>.lid{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;align-items:flex-start}.lh b{font-size:var(--fs-lg);font-weight:700;letter-spacing:-.01em}
.lh b{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rob{align-self:center;flex:none;padding:1px 8px;border:1px solid var(--line);border-radius:var(--r-pill);font-size:var(--fs-xs);color:var(--muted)}.lh .meta{white-space:nowrap}
.thm{align-self:center;min-height:32px;min-width:32px;padding:0 8px;border:0;background:none;color:var(--muted);font-size:var(--fs-sm);line-height:1}
.thm::before{content:"◐"}:root[data-theme=light] .thm::before{content:"☀"}:root[data-theme=dark] .thm::before{content:"☾"}.thm:hover{color:var(--text)}.ins{align-self:center;min-height:32px;padding:0 10px;border:1px solid var(--line);border-radius:999px;background:none;color:var(--text);font-size:var(--fs-sm);white-space:nowrap}.ins[hidden],.ins-ios[hidden]{display:none}.ins-ios{margin:0 10px 10px;font-size:var(--fs-sm);color:var(--muted);line-height:1.5}
.tabs{display:flex;gap:var(--sp-1);overflow-x:auto;scrollbar-width:none;background:var(--panel);border:1px solid var(--line);border-radius:var(--r);padding:var(--sp-1);margin:0 var(--sp-1) 10px;box-shadow:var(--sh-1)}
.tab{flex:1 0 auto;display:flex;align-items:center;justify-content:center;min-height:36px;padding:6px 10px;border-radius:var(--r-sm);color:var(--muted);font-weight:500;white-space:nowrap}
.tab.on{background:var(--bg);color:var(--text);font-weight:600;box-shadow:var(--sh-1)}a.tab:hover:not(.on){color:var(--text)}
.chips{display:flex;gap:6px;padding:0 6px 8px;flex-wrap:wrap}.chip{display:inline-flex;align-items:center;min-height:32px;padding:4px 12px;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--panel);color:var(--muted);font-size:var(--fs-sm)}
.chip.on{color:var(--text);background:var(--on);border-color:transparent;font-weight:600}.chip.hot{color:var(--needs);background:color-mix(in srgb,var(--needs) 16%,transparent);border-color:transparent}
button{font:inherit;min-height:var(--tap);min-width:52px;padding:8px 14px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--bubble);color:var(--text);cursor:pointer}
button.primary{background:var(--needs);border-color:var(--needs);color:#1b1200;font-weight:600}
.empty{display:flex;flex-direction:column;align-items:center;gap:6px;margin:24px 10px;padding:22px 16px;border:1px dashed var(--line);border-radius:var(--r);text-align:center;color:var(--muted)}
.empty .ei{font-size:26px;line-height:1}.empty p{margin:0;font-size:var(--fs-md);color:var(--text)}.empty .ea{font-size:var(--fs-sm);color:var(--muted)}
.tabs.short{display:none}.tmore{position:static}.tmore>summary{list-style:none;cursor:pointer}.tmore>summary::-webkit-details-marker{display:none}
.tgrid{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:6;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:8px;background:var(--panel);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--sh-2)}.tgrid .tab{min-height:var(--tap)}
@media (max-width:767px){.tabs.full{display:none}.tabs.short{display:flex;position:relative;overflow:visible;background:var(--panel)}.tabs.short>.tab,.tabs.short>.tmore>summary{flex:1 1 0;min-width:0;padding:6px 4px;font-size:var(--fs-sm)}.tabs.short>.tmore{flex:1 1 0;display:flex}
.tab,.thm,.ins{min-height:var(--tap)}.thm{min-width:var(--tap)}.lnav{display:contents}.lh .brand,.lh .meta .d,.lh .meta .z{display:none}}
@media (max-width:767px){.lnav>.tabs.short{position:sticky;top:max(6px,env(safe-area-inset-top));z-index:4;box-shadow:0 -12px 0 var(--list),var(--sh-1)}}
.tabs{--fade:var(--panel);background:linear-gradient(90deg,var(--fade) 40%,transparent) left/28px 100% no-repeat local,linear-gradient(270deg,var(--fade) 40%,transparent) right/28px 100% no-repeat local,
radial-gradient(farthest-side at 0 50%,var(--edge),transparent) left/12px 100% no-repeat scroll,radial-gradient(farthest-side at 100% 50%,var(--edge),transparent) right/12px 100% no-repeat scroll,var(--fade)}
@media (min-width:768px){.tabs{flex-wrap:wrap}}`;
