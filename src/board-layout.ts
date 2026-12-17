/** The page frame every tab shares: the list column, the record and its composer, the ask cards, the flash. */
export const FRAME_STYLE = `.app{min-height:100dvh}.list{background:var(--list);padding:max(10px,env(safe-area-inset-top)) 8px 32px}
.pane{display:flex;flex-direction:column;min-height:100dvh;min-width:0}
.has-c .list{display:none}body:not(.has-c) .pane{display:none}
.sec{font-size:var(--fs-sm);font-weight:600;color:var(--muted);margin:14px 10px 2px}.sec .needs{color:var(--needs-t)}details.sec summary{cursor:pointer}
.row{display:flex;gap:10px;align-items:flex-start;padding:9px 10px;border-radius:var(--r-sm);color:var(--text)}a.row:hover,.row.on{background:var(--on)}
.rb{min-width:0;flex:1}.rt{display:flex;gap:8px;align-items:baseline}.rt b{font-weight:600;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rs{display:block;color:var(--muted);font-size:var(--fs-sm);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.proj{color:var(--muted)}
.ago{color:var(--muted);font-size:var(--fs-xs);white-space:nowrap}.pr,.repo{font-size:var(--fs-xs);color:var(--needs-t);white-space:nowrap}.repo{color:var(--muted);background:var(--panel);padding:0 6px;border-radius:var(--r-xs)}
.w.s-needs{color:var(--needs-t)}.w.s-unread{color:var(--green-t)}.w.s-working{color:var(--blue)}
.ic{flex:none;width:18px;height:18px;margin-top:2px;border-radius:50%;display:grid;place-items:center;font:700 12px/1 system-ui;color:#111}
.ic.s-needs{background:var(--needs)}.ic.h-error{background:var(--red)}.ic.s-unread{background:none}.ic.s-unread::after{content:"";width:9px;height:9px;border-radius:50%;background:var(--green)}
.ic.s-working:not(.h-error){border:2px solid var(--blue);border-right-color:transparent;animation:spin 1.4s linear infinite}
.ic.s-revisit:not(.h-error){border:2px solid var(--idle)}.ic.s-idle{background:none}.ic.s-idle::after{content:"";width:7px;height:7px;border-radius:50%;background:var(--idle)}
@keyframes spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.ic{animation:none!important}}
.rec-h{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:10px;padding:max(10px,env(safe-area-inset-top)) 14px 10px;
background:color-mix(in srgb,var(--bg) 90%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.back{font-size:20px;padding:2px 8px 2px 0;color:var(--muted)}.title{min-width:0;flex:1}.title b{font-weight:600;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.thread{flex:1;width:100%;max-width:800px;margin:0 auto;padding:16px 16px 8px;display:flex;flex-direction:column;gap:14px}
h3.needs{margin:0;font-size:var(--fs-md);color:var(--needs-t)}.msg{display:flex;flex-direction:column;overflow-wrap:anywhere}.msg.me{align-items:flex-end}
.bubble{background:var(--bubble);border-radius:var(--r-lg);padding:9px 14px;max-width:85%;white-space:pre-wrap}.text{white-space:pre-wrap}
.msg .meta{margin-top:3px}.meta.bad{color:var(--red)}.ev{margin:2px 0;font-size:var(--fs-sm);overflow-wrap:anywhere}
.work{color:var(--muted);font-size:var(--fs-sm)}.work summary{cursor:pointer;list-style:none}.work summary::before{content:"›";display:inline-block;margin-right:6px;transition:transform .15s}
.work[open] summary::before{transform:rotate(90deg)}.work pre{margin:6px 0 4px 10px;padding:8px 10px;border-left:2px solid var(--line);white-space:pre-wrap;
overflow-wrap:anywhere;font:12.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}.more summary{color:var(--link);cursor:pointer}
.prs summary{cursor:pointer;font-weight:600}.prs ul{margin:6px 0 0;padding-left:18px}.note{color:var(--muted);font-size:var(--fs-sm);margin:6px 10px}
.ask{background:color-mix(in srgb,var(--needs) 9%,var(--panel));border:1px solid color-mix(in srgb,var(--needs) 45%,transparent);border-radius:var(--r);padding:12px 14px;box-shadow:var(--sh-1)}
.asks .ask{overflow-wrap:anywhere}.proj-sec{margin:12px 2px 6px;font-size:var(--fs-sm);font-weight:600;color:var(--muted);overflow-wrap:anywhere}.proj-sec span{font-weight:400}
.guide{margin:4px 2px 8px;color:var(--needs-t);font-size:var(--fs-sm);font-weight:600}.atable{border:1px solid var(--line);border-radius:var(--r);overflow:hidden;background:var(--panel)}
.arow+.arow{border-top:1px solid var(--line)}.arow>summary{list-style:none;display:grid;grid-template-columns:1.4em minmax(0,3.6em) minmax(0,1fr) minmax(0,4.6em) 2.4em;gap:6px;align-items:center;padding:10px 8px;min-height:44px;box-sizing:border-box;cursor:pointer;font-size:var(--fs-sm)}.arow>summary::-webkit-details-marker{display:none}
.arow>summary>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.an{color:var(--needs-t);text-align:right}.aa,.ag{color:var(--muted)}.ag{text-align:right}.ar{color:var(--needs-t)}.arow[open]>summary{background:color-mix(in srgb,var(--needs) 9%,var(--panel))}.arow>.ask{border:0;border-radius:0;box-shadow:none}
.bulk{margin:0 0 8px}.bulk .primary{min-height:44px}.bnote{margin:6px 2px 0;font-size:var(--fs-sm)}.bulkd{max-width:min(92vw,560px);border:1px solid var(--line);border-radius:var(--r);background:var(--panel);color:inherit}.bulkd ol{max-height:50vh;overflow:auto;padding-left:20px;font-size:var(--fs-sm)}.bq{font-weight:700;margin:0 0 8px}
.ask.tidy .q{font-size:var(--fs-lg,1.05em);margin:0 0 4px}.ask.tidy .more{margin:0 0 8px;font-size:var(--fs-sm)}.ask.tidy .more summary{cursor:pointer;color:var(--muted)}.ask.tidy .recbtn{flex:1 1 100%;min-height:48px;font-weight:700;text-align:left;white-space:normal}.kicker{margin:0 0 4px;color:var(--needs-t);font-size:var(--fs-sm)}.q{font-weight:600;margin:0 0 6px}.ask .target{margin:0 0 6px;font-size:var(--fs-sm);color:var(--muted)}.opts{margin:0 0 10px;padding-left:20px}
.opts em{color:var(--needs-t);font-style:normal;font-size:var(--fs-xs)}fieldset{border:0;margin:0;padding:0;min-width:0}.buttons{display:flex;flex-wrap:wrap;gap:8px}
fieldset:disabled textarea{opacity:.45}fieldset:disabled button{background:var(--bubble);border-color:var(--line);color:var(--muted);cursor:not-allowed}
.sent{color:var(--green-t);font-weight:600;margin:8px 0 0}.fnote{margin:8px 0 0;font-size:var(--fs-sm);color:var(--muted)}.fnote.bad{color:var(--red)}
.flash{margin:8px 12px;border-radius:var(--r-sm);padding:9px 12px;background:color-mix(in srgb,var(--green) 18%,var(--bg))}.flash.bad{background:color-mix(in srgb,var(--red) 22%,var(--bg))}
.composer{position:sticky;bottom:0;padding:8px 12px max(12px,env(safe-area-inset-bottom));background:linear-gradient(transparent,var(--bg) 35%)}
.box{max-width:800px;margin:0 auto;display:flex;align-items:flex-end;gap:8px;background:var(--panel);border:1px solid var(--line);border-radius:var(--r-pill);padding:7px 7px 7px 16px}
.box textarea{flex:1;min-height:42px;max-height:40vh;resize:none;border:0;outline:0;background:transparent;color:var(--text);font:inherit;padding:9px 0;field-sizing:content}
.box button{flex:none;width:40px;min-width:40px;height:40px;min-height:40px;padding:0;border-radius:50%;background:var(--needs);border-color:var(--needs);color:#1b1200;font-size:var(--fs-lg)}
#news{position:fixed;left:50%;bottom:92px;transform:translateX(-50%);background:var(--needs);color:#1b1200;padding:6px 14px;border-radius:var(--r-pill);font-size:var(--fs-sm);z-index:6}
@media (min-width:768px){.app{display:grid;grid-template-columns:320px minmax(0,1fr)}.list{position:sticky;top:0;align-self:start;height:100dvh;overflow-y:auto;border-right:1px solid var(--line)}
.has-c .list{display:block}body:not(.has-c) .pane{display:flex}.back{display:none}}`;

/**
 * The board's wide-screen frame. From 1024px: a nav column (header, every tab, the limits) and the tab's own content in
 * the middle; tabs that open an item (문서, 쿠파스, ...) put their list in the middle and the item on the right. The
 * lead's conversation is the right column from 1441px, and a panel the 💬 button slides over from the right below that.
 * The detail column is a drawer behind the 미션 button. Also the phone fixes no tab's own style owns.
 */
export const LAYOUT_STYLE = `.cv,.cvb{display:none}
@media (min-width:1024px){.app.mk{grid-template-columns:248px minmax(0,1fr)}.app.mk.pj{grid-template-columns:248px 340px minmax(0,1fr)}
.app.mk>.list{display:contents}.app.mk .lnav{grid-column:1;grid-row:1;position:sticky;top:0;align-self:start;height:100dvh;overflow:hidden auto;background:var(--list);border-right:1px solid var(--line);padding:max(10px,env(safe-area-inset-top)) 8px 24px}
.app.mk .lnav .lh{flex-wrap:wrap;row-gap:2px}.app.mk .lnav .lh b{flex:1 0 100%}.app.mk .lnav .thm{margin-left:-8px}
.app.mk .lnav .tabs.full{flex-direction:column;flex-wrap:nowrap;gap:2px;background:none;border:0;box-shadow:none;padding:0;margin:4px 0 12px}.app.mk .lnav .tab{flex:none;justify-content:flex-start;min-height:38px;padding:6px 12px}
.app.mk .lnav .quotas{margin:0 2px}.app.mk .lbody{grid-column:2;grid-row:1;min-width:0;width:100%;max-width:960px;justify-self:center;padding:20px 28px 48px}
.app.mk.pj .lbody{max-width:none;padding:12px 10px 32px;border-right:1px solid var(--line);background:var(--list);position:sticky;top:0;align-self:start;height:100dvh;overflow-y:auto}
.app.mk .pane{grid-column:3;grid-row:1;min-width:0}.app.mk:not(.pj) .pane{position:sticky;top:0;align-self:start;height:100dvh;min-height:0;overflow:hidden auto;border-left:1px solid var(--line);background:var(--bg)}
.app.mk:not(.pj) .thread{padding:12px 14px 8px}.app.mk .lbody .row{border-radius:var(--r);padding:11px 14px}.app.mk .lbody .sec{margin:20px 14px 6px;font-size:var(--fs-md)}
.app.mk .dt{display:block;position:fixed;width:1px;height:1px;opacity:0;pointer-events:none}.app.mk .dtb{display:block;position:fixed;top:12px;right:16px;z-index:7;padding:6px 14px;border-radius:var(--r-pill);background:var(--panel);border:1px solid var(--line);font-size:var(--fs-sm);font-weight:600;cursor:pointer}
.app.mk .rec-h{padding-right:96px}.app.mk .detail{position:fixed;top:0;right:0;bottom:0;z-index:9;width:min(360px,88vw);height:auto;border-left:1px solid var(--line);box-shadow:var(--sh-2);transform:translateX(100%);visibility:hidden;transition:transform .2s,visibility .2s}
.app.mk .dt:checked~.detail{transform:none;visibility:visible}.app.mk .dt:checked~.dts{display:block;position:fixed;inset:0;z-index:8;background:rgb(0 0 0/.35)}
}
@media (min-width:1441px){.app.mk{grid-template-columns:248px minmax(0,1fr) 420px}}
@media (min-width:1024px) and (max-width:1440px){.app.mk:not(.pj) .lbody{max-width:1080px}
.app.mk:not(.pj) .pane{position:fixed;top:0;right:0;bottom:0;z-index:9;width:min(460px,92vw);height:auto;box-shadow:var(--sh-2);transform:translateX(100%);visibility:hidden;transition:transform .2s,visibility .2s}
.cv{display:block;position:fixed;width:1px;height:1px;opacity:0;pointer-events:none}.app.mk:not(.pj) .cv:checked~.pane{transform:none;visibility:visible}
.app.mk:not(.pj) .cvb{display:flex;align-items:center;gap:6px;position:fixed;right:24px;bottom:24px;z-index:10;min-height:var(--tap);padding:0 18px;border-radius:var(--r-pill);background:var(--needs);color:#1b1200;font-weight:700;box-shadow:var(--sh-2);cursor:pointer}
.cv:checked~.cvb{right:calc(min(460px,92vw) + 16px)}.app.mk .dtb{right:auto;left:264px}}
@media (max-width:767px){.atable{border:0;background:none;overflow:visible;display:flex;flex-direction:column;gap:8px}.arow+.arow{border-top:0}.arow{border:1px solid var(--line);border-radius:var(--r);background:var(--panel);box-shadow:var(--sh-1);overflow:hidden}
.arow>summary{grid-template-columns:1.6em minmax(0,1fr) auto;grid-template-areas:"n q q" ". a g" ". r r";row-gap:4px;padding:12px}.arow>summary>.an{grid-area:n;text-align:left}.arow>summary>.aq{grid-area:q;white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;font-size:var(--fs-md);font-weight:600;color:var(--text)}
.arow>summary>.aa{grid-area:a}.arow>summary>.ag{grid-area:g}.arow>summary>.ar{grid-area:r;justify-self:start;max-width:100%;padding:3px 10px;border-radius:var(--r-pill);background:color-mix(in srgb,var(--needs) 14%,transparent);font-weight:600}
.ixb{flex-direction:column;overflow:visible;padding:0 6px 16px;-webkit-mask-image:none;mask-image:none}.ixc{flex:none}.doc .back{display:inline-flex;align-items:center;min-height:var(--tap);min-width:var(--tap)}.toc li{margin:0}.toc a{display:block;padding:9px 0}}
.astale{margin:10px 0 0}.astale>summary{cursor:pointer;color:var(--muted);font-size:var(--fs-sm);font-weight:600;min-height:var(--tap);display:flex;align-items:center}.ast.l-done{color:var(--green-t)}.thh time,.cpbt time{color:var(--muted)}
.md .tbl{--fade:var(--bg);background:linear-gradient(90deg,var(--fade) 40%,transparent) left/24px 100% no-repeat local,linear-gradient(270deg,var(--fade) 40%,transparent) right/24px 100% no-repeat local,radial-gradient(farthest-side at 0 50%,var(--edge),transparent) left/10px 100% no-repeat scroll,radial-gradient(farthest-side at 100% 50%,var(--edge),transparent) right/10px 100% no-repeat scroll,var(--fade)}.md tbody tr td{background-clip:padding-box}.md>table{display:block;overflow-x:auto}
.lkx span{color:var(--text)}.lkx span:first-child{font-weight:600;background:color-mix(in srgb,var(--blue) 14%,transparent)}.lkx .cl{background:color-mix(in srgb,var(--green) 16%,transparent)}.lkx .un{background:color-mix(in srgb,var(--needs) 16%,transparent);color:var(--needs-t)}
@media (max-width:767px){:root:not(.qset) .quotas>.qrow{display:none}:root:not(.qset) .quotas .qtop{display:flex}:root:not(.qset) .quotas .qx::after{content:" ▾"}}
.dmeta span:first-child{font-weight:600;color:var(--text);border-color:color-mix(in srgb,var(--blue) 40%,var(--line))}`;
