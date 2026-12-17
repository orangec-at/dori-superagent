import { askFor } from "./asks.ts";
import { type BotLive, LIVE_WORD, type LiveState } from "./board-live.ts";
import { avatar, hue } from "./board-mission-html.ts";
import { dualMembers, PAIR_DAYS, type TeamPairs, teamRooms } from "./board-office-teams.ts";
import { whenLight } from "./board-theme.ts";
import { esc } from "./board-thread-html.ts";
import { type Agenda, FLOOR_OF, floorRank, floorSign, hq, ORDER, officeHref } from "./board-office-hq.ts";

/**
 * The 사무실 tab: the 지금 tab's LiveState drawn as a 2D pixel office, one room per machine and one desk per bot in
 * agents.json order, so a bot keeps its seat. No state of its own: each bot's look follows its LiveStatus. Everything is
 * drawn here (CSS and inline SVG; the head is the board's avatar) and moves only by CSS animation, still under
 * prefers-reduced-motion.
 */
export type Pose = "typing" | "sit" | "rest";
export type Mark = "bubble" | "check" | "bang" | "ask" | null;
/** How one bot looks: its pose, what floats over its head (`say`) and the line under its name tag. */
export type Look = { pose: Pose; mark: Mark; dim: boolean; say: string; caption: string };
export type Zone = { machine: string; label: string; bots: BotLive[] };

/** The time of day in KST, as the board's header shows it. */
const hhmm = (at: number): string => new Date(at + 9 * 3_600_000).toISOString().slice(11, 16);

export function officeLook(b: BotLive): Look {
  const one = (pose: Pose, mark: Mark, say: string, caption: string, dim = false): Look => ({
    pose,
    mark,
    dim,
    say,
    caption,
  });
  const at = (fallback: string): string => b.basis ?? (b.at === null ? b.word : fallback);
  if (b.status === "working")
    return one(
      "typing",
      "bubble",
      b.task ?? (b.row ? "" : b.word),
      b.basis ?? (b.running > 1 ? `${b.word} · ${b.running}건` : b.word),
    );
  if (b.status === "done") return one("sit", "check", "✓", at(`${hhmm(b.at ?? 0)} 끝냄`));
  if (b.status === "failed") return one("sit", "bang", b.task ?? "!", at(`${b.word} · ${hhmm(b.at ?? 0)}`));
  if (b.status === "unsure") return one("sit", "ask", b.task ?? "?", at(`${b.word} · ${hhmm(b.at ?? 0)}`));
  if (b.status === "idle") return one("rest", null, "", b.basis ?? b.word);
  return one("sit", "ask", "?", b.basis ?? (b.at === null && !b.row ? "기록 없음" : b.word), true);
}

/** A room's sign: the Mac mini under any of the names its bots give it, else the machine's own name. */
const zoneLabel = (machine: string): string => (/mini|mac/i.test(machine) ? "Mac mini" : machine);

/** The bots by machine, rooms in the order their first bot appears in agents.json, seats in that order too. */
export function officeZones(bots: BotLive[]): Zone[] {
  const zones = new Map<string, Zone>();
  for (const b of bots) {
    const label = zoneLabel(b.machine);
    const z = zones.get(label) ?? { machine: b.machine, label, bots: [] };
    z.bots.push(b);
    zones.set(label, z);
  }
  return [...zones.values()];
}

const SVG = `xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" aria-hidden="true"`;
const CHAIR = `<svg class="ch" ${SVG} viewBox="0 0 16 20"><rect x="1" y="0" width="14" height="13" class="c1"/><rect x="2" y="1" width="12" height="11" class="c2"/><rect x="7" y="13" width="2" height="5" class="c1"/><rect x="3" y="18" width="10" height="2" class="c1"/></svg>`;
const DESK = `<svg class="dk" ${SVG} viewBox="0 0 48 24"><rect x="2" y="0" width="15" height="10" class="m1"/><rect x="3" y="1" width="13" height="8" class="scr"/><rect x="4" y="2" width="6" height="1" class="ln"/><rect x="4" y="4" width="9" height="1" class="ln"/><rect x="4" y="6" width="4" height="1" class="ln"/>
<rect x="8" y="10" width="3" height="1" class="m1"/><rect x="20" y="10" width="11" height="1" class="m1"/><rect x="38" y="7" width="4" height="4" class="mug"/><rect x="42" y="8" width="1" height="2" class="mug"/>
<rect x="0" y="11" width="48" height="3" class="d1"/><rect x="1" y="14" width="46" height="10" class="d2"/><rect x="3" y="16" width="18" height="6" class="d1"/><rect x="27" y="16" width="18" height="6" class="d1"/><rect x="11" y="18" width="2" height="1" class="d3"/><rect x="35" y="18" width="2" height="1" class="d3"/></svg>`;

export const OFFICE_STYLE = `.of{display:flex;flex-direction:column;gap:12px;margin:0 2px}.room{border:3px solid var(--line);background:repeating-conic-gradient(var(--fl1) 0 25%,var(--fl2) 0 50%) 0 0/16px 16px;min-width:0}
.of{--fl1:#1d2a2e;--fl2:#19252a;--wall:#2a3a40;--wood:#8a5a35;--wood2:#6b4426;--wood3:#d9b26a;--mon:#3a4549;--seat:#3d4f8f;--seat2:#5468b0}
${whenLight(" .of", "--fl1:#e9e2d4;--fl2:#e1d8c6;--wall:#cfc4ad;--wood:#b07a4a;--wood2:#8d5c33;--wood3:#f0d08a;--mon:#4b5559;--seat:#5a6cb8;--seat2:#7d8fd6")}
.wall{display:flex;justify-content:space-between;align-items:center;gap:8px;background:var(--wall);padding:5px 9px;border-bottom:3px solid var(--line);font-size:13px}.wall b{background:var(--panel);padding:1px 8px;border:2px solid var(--line);font-size:13px}.wall span{color:var(--muted);font-size:12px}
.desks{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:10px 6px;padding:8px 6px 10px}
.seat{display:flex;flex-direction:column;align-items:center;min-width:0;color:var(--text);padding:2px;border:2px solid transparent}.seat:hover,.seat:focus-visible{border-color:var(--link);outline:none}
.say{position:relative;height:36px;max-width:100%;display:flex;align-items:flex-end}.say i{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font:600 var(--fs-xs)/1.3 inherit;font-style:normal;background:var(--panel);color:var(--text);border:2px solid var(--text);padding:1px 5px;overflow-wrap:anywhere;text-align:center;box-shadow:2px 2px 0 var(--line)}
.say i::after{content:"";position:absolute;bottom:-4px;left:58%;width:6px;height:6px;background:var(--text)}.say i.one{font-size:15px;line-height:1.1;padding:1px 7px}
.m-check i{background:var(--green);border-color:var(--green);color:#06210f}.m-check i::after{background:var(--green)}.m-bang i{background:var(--red);border-color:var(--red);color:#fff}.m-bang i::after{background:var(--red)}
.m-ask i{border-style:dashed}.say:empty{visibility:hidden}
.spot{position:relative;width:92px;height:70px;max-width:100%}.dk{position:absolute;left:0;bottom:0;width:92px;height:46px}.ch{position:absolute;left:48px;bottom:14px;width:30px;height:38px}
.c1{fill:var(--seat)}.c2{fill:var(--seat2)}.m1{fill:var(--mon)}.scr{fill:#0c1416}.ln{fill:transparent}.d1{fill:var(--wood)}.d2{fill:var(--wood2)}.d3{fill:var(--wood3)}.mug{fill:transparent}
.who{position:absolute;left:50px;bottom:20px;width:26px;display:flex;flex-direction:column;align-items:center;transform-origin:50% 100%}
.who .av.hd{width:24px;height:24px;border-radius:3px;font-size:12px;image-rendering:pixelated;border:2px solid #0d1214;position:relative;z-index:1}
.bd{width:26px;height:20px;margin-top:-2px;background:hsl(var(--h) 45% 48%);border:2px solid #0d1214;border-bottom:0}
.arm{position:absolute;bottom:2px;width:7px;height:6px;background:hsl(var(--h) 45% 40%);border:2px solid #0d1214;z-index:2}.arm.l{left:-5px}.arm.r{right:-5px}
.zz{position:absolute;left:76px;top:2px;font:700 12px/1 monospace;color:var(--text)}
.o-working .scr{fill:color-mix(in srgb,var(--blue) 55%,#0c1416)}.o-working .ln{fill:#d7e8ff;animation:scr 1.2s steps(2) infinite}
.o-working .arm{bottom:-6px;animation:tp .5s steps(2) infinite}.o-working .arm.r{animation-delay:.25s}
.o-done .scr{fill:color-mix(in srgb,var(--green) 45%,#0c1416)}.o-failed .scr{fill:color-mix(in srgb,var(--red) 55%,#0c1416)}.o-unsure .scr{fill:color-mix(in srgb,var(--needs) 45%,#0c1416)}
.o-idle .who{transform:rotate(-7deg) translateY(2px)}.o-idle .mug{fill:#e8e1d2}.o-idle .zz{animation:zz 2.4s steps(4) infinite}
.o-unknown .spot,.o-unknown .say{opacity:.42;filter:grayscale(1)}.o-unknown .tag{color:var(--muted)}
.tag{margin-top:3px;max-width:100%;font-size:13px;background:var(--panel);border:2px solid var(--line);padding:0 6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cap{max-width:100%;margin-top:2px;padding:0 4px;background:var(--panel);font-size:var(--fs-xs);color:var(--muted);text-align:center;overflow-wrap:anywhere}.o-working .cap{color:var(--blue)}.o-done .cap{color:var(--green-t)}.o-failed .cap{color:var(--red)}.o-unsure .cap{color:var(--needs-t)}
@keyframes tp{50%{transform:translateY(-3px)}}@keyframes scr{50%{opacity:.25}}@keyframes zz{0%{transform:translate(0,4px);opacity:0}50%{opacity:1}100%{transform:translate(4px,-6px);opacity:0}}
@media (prefers-reduced-motion:reduce){.of *,.of *::before,.of *::after{animation:none!important}}
.ofby{display:flex;gap:6px;margin:0 2px 8px;font-size:13px}.ofby a{padding:2px 10px;border:2px solid var(--line);color:var(--text);text-decoration:none}.ofby a.on{background:var(--panel);border-color:var(--link);font-weight:700}
.pairs{margin:0;padding:4px 9px;font-size:12px;color:var(--muted);border-bottom:2px solid var(--line);background:color-mix(in srgb,var(--wall) 60%,transparent);overflow-wrap:anywhere}
.mc{max-width:100%;padding:0 4px;background:var(--panel);font-size:var(--fs-xs);color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dual{font-style:normal;margin-left:3px;padding:0 3px;border:1px solid var(--muted);font-size:var(--fs-xs)}
.hq{border:3px solid var(--line);background:var(--panel);margin:0 2px 12px;padding:10px 12px 6px}.hq h3{margin:0;font-size:15px}.hq h3 span{color:var(--needs-t)}.hq>.note{margin:2px 0 8px}
.fl{background:#3b2f25;color:#f0d08a;font:700 12px/1 monospace;padding:4px 6px;margin-right:auto}.wall .fl+b{margin-right:auto}
@media (max-width:767px){body:not(.has-c) .app.ofm .pane{display:flex;min-height:0}}.app.ofm .pane{padding:12px 14px 24px;overflow-y:auto}
.co{margin:0 2px 10px;font-size:20px;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.co span{font-size:14px;color:var(--muted)}.co span b{color:var(--needs-t)}
.kb3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;align-items:start;margin-bottom:12px}@media (max-width:767px){.kb3{grid-template-columns:minmax(0,1fr)}}
.kl{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);padding:8px;min-width:0}.kl h4{margin:0 0 8px;font-size:13px}.kl h4 small{color:var(--muted);font-weight:400}
.kc{display:block;border:1px solid color-mix(in srgb,var(--needs) 55%,var(--line));background:color-mix(in srgb,var(--needs) 9%,var(--bg));border-radius:var(--r-sm);padding:7px 9px;margin-bottom:7px;color:var(--text);text-decoration:none;font-size:13px}
.kc b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:600}.kc span{display:block;font-size:var(--fs-xs);color:var(--needs-t)}.kc.on{outline:2px solid var(--needs)}
.kc.on b,.kc:hover b,.kc:focus-visible b{display:block}
.kl.ans .kc{border-color:color-mix(in srgb,var(--green) 55%,var(--line));background:color-mix(in srgb,var(--green) 9%,var(--bg))}.kl.ans .kc span{color:var(--green-t)}.kc+.amore,.kl .amore{font-size:12px}
.bld{margin:14px 2px 0;border:3px solid var(--line);border-top:0;background:var(--wall,#2a3a40)}.bld::before{content:"";display:block;height:14px;background:repeating-linear-gradient(90deg,var(--line) 0 18px,transparent 18px 26px);border-top:3px solid var(--line)}
.bld .of{gap:0;margin:0}.bld .room{border-width:0 0 6px;border-color:var(--line)}.bld .room:last-child{border-bottom:0}.ofn a{display:block;padding:8px 12px;border-radius:var(--r-sm);color:var(--text)}.ofn a:hover{background:var(--panel)}`;

/** A desk of the 팀별 view also names its machine (the room no longer does) and says 겸임 for a bot in several teams. */
type DeskExtra = { dual: boolean };

function seat(b: BotLive, imgs: Record<string, string>, by: string | null, extra?: DeskExtra): string {
  const id = b.row ?? `bot:${b.name}`;
  const href = officeHref(by, "c", id);
  const img = imgs[id];
  const look = officeLook(b);
  const face = avatar(img ? { id, label: b.label, sub: "", img } : { id, label: b.label, sub: "" }, "hd");
  const about = `${b.label}${b.role ? ` (${b.role})` : ""} · ${b.word}${b.task ? ` · ${b.task}` : ""}`;
  const say = look.say ? `<i${[...look.say].length === 1 ? ' class="one"' : ""}>${esc(look.say)}</i>` : "";
  const tag = b.linkless ? "span" : "a";
  return `<${tag} class="seat o-${b.status}"${b.linkless ? "" : ` href="${esc(href)}"`} ${b.row ? `data-row="${esc(b.row)}"` : `data-bot="${esc(b.name)}"`} data-look="${look.pose}" title="${esc(about)}" aria-label="${esc(about)}">
<span class="say${look.mark ? ` m-${look.mark}` : ""}">${say}</span><span class="spot">${CHAIR}<span class="who" style="--h:${hue(id)}">${face}<span class="bd"></span><span class="arm l"></span><span class="arm r"></span></span>${DESK}${look.pose === "rest" ? '<span class="zz">z</span>' : ""}</span>
<b class="tag">${esc(b.label)}</b><span class="cap">${esc(look.caption)}</span>${extra ? `<span class="mc">${esc(zoneLabel(b.machine))}${extra.dual ? '<em class="dual">겸임</em>' : ""}</span>` : ""}</${tag}>`;
}

const room = (attr: string, sign: string, count: string, desks: string, under = "", floor = ""): string =>
  `<section class="room" ${attr}><header class="wall">${floor ? `<span class="fl">${floor}</span>` : ""}<b>${esc(sign)}</b><span>${count}</span></header>${under}<div class="desks">${desks}</div></section>`;

/** The line under a team's sign: its last 7 days' count and busiest pair, by Korean name; nothing when unread. */
function pairLine(p: TeamPairs | undefined, label: (name: string) => string): string {
  if (!p) return "";
  const top = p.top ? `<br>${esc(label(p.top.a))}·${esc(label(p.top.b))} ${p.top.n}` : "";
  return `<p class="pairs">최근 ${PAIR_DAYS}일 주고받은 일 ${p.total}건${top}</p>`;
}

/**
 * The 팀별 rooms as a building: the leads on the roof, then a room per team by floor, then 팀 없음; each desk names its
 * machine and each floor shows the asks of the projects it owns over its desks.
 */
function teamOffice(live: LiveState, imgs: Record<string, string>, agenda: Agenda | null, by: string | null): string {
  const t = live.teams?.teams ?? [];
  const split = teamRooms(live.bots, t);
  const dual = dualMembers(t);
  const label = (name: string): string => live.bots.find((b) => b.name === name)?.label ?? name;
  const desks = (bots: BotLive[]): string => bots.map((b) => seat(b, imgs, by, { dual: dual.has(b.name) })).join("");
  const lead = split.lead.length
    ? room('id="team-lead" data-team="lead"', "조율", `lead ${split.lead.length}`, desks(split.lead), "", "RF")
    : "";
  const floorAsks = (id: string): string => {
    const n = agenda?.asks.filter((x) => FLOOR_OF[x.project ?? ""] === id).length ?? 0;
    return n ? ` · 안건 ${n}` : "";
  };
  const teams = [...split.teams]
    .sort((x, y) => floorRank(x.team.id) - floorRank(y.team.id))
    .map(({ team, bots }) =>
      room(
        `id="team-${esc(team.id)}" data-team="${esc(team.id)}"${team.note ? ` title="${esc(team.note)}"` : ""}`,
        team.name,
        `${bots.length}명${floorAsks(team.id)}`,
        desks(bots),
        pairLine(live.teams?.pairs?.[team.id], label),
        floorSign(team.id),
      ),
    );
  const none = split.none.length
    ? room('data-team="none"', "팀 없음", `봇 ${split.none.length}`, desks(split.none))
    : "";
  return lead + teams.join("") + none;
}

const toggle = (byTeam: boolean): string =>
  `<nav class="ofby"><a${byTeam ? ' class="on" aria-current="page"' : ""} href="/?tab=office">팀별</a><a${byTeam ? "" : ' class="on" aria-current="page"'} href="/?tab=office&amp;by=machine">머신별</a></nav>`;

/**
 * The 사무실 main pane: with `checks` (the open asks) 도리 컴퍼니's title and 대표실's 결정 칸반 on top, then the counts as on
 * the 지금 tab and the building: a floor per team (`byTeam`) when board.json has teams, with a 팀별 | 머신별 switch, else a
 * room per machine. `data-live` makes board.js reload it.
 */
export function officeTab(
  live: LiveState | null,
  imgs: Record<string, string>,
  byTeam = false,
  checks: Agenda | null = null,
): string {
  if (!live?.bots.length) return `<p class="note" data-live>agents.json에 봇이 없어요.</p>`;
  const counts = ORDER.map((s) => [s, live.bots.filter((b) => b.status === s).length] as const).filter(([, n]) => n);
  const head = `<p class="agsum" data-live>${counts.map(([s, n]) => `${LIVE_WORD[s]} ${n}`).join(" · ")}</p>`;
  const teams = !!live.teams?.teams.length;
  const agenda = checks && { ...checks, asks: checks.asks.filter((a) => askFor(a) === "jaeil") };
  const by = checks?.by ?? null;
  const rooms =
    teams && byTeam
      ? teamOffice(live, imgs, agenda, by)
      : officeZones(live.bots)
          .map(
            (z) =>
              `<section class="room" data-machine="${esc(z.label)}"><header class="wall"><b>${esc(z.label)}</b><span>${z.bots.some((b) => b.row) ? "lead · " : ""}봇 ${z.bots.filter((b) => !b.row).length}</span></header>` +
              `<div class="desks">${z.bots.map((b) => seat(b, imgs, by)).join("")}</div></section>`,
          )
          .join("");
  const foot = `<p class="note">자리를 누르면 오른쪽에 그 봇이, 안건을 누르면 그 안건이 자세히 나와요. '지금' 탭과 같은 기록으로 판단하고 30초마다 저절로 새로 읽어요.</p>`;
  return `${agenda ? hq(agenda) : ""}${teams ? toggle(byTeam) : ""}${head}<div class="bld"><div class="of">${rooms}</div></div>${foot}`;
}
