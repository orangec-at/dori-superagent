import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { MachinesFile, MachineState } from "../src/machines-collect.ts";
import type { Power } from "../src/machines.ts";
import { HOST, NOW, PHONE, start, tailnet } from "./board-setup.ts";

const at = (minutesAgo: number): number => NOW - minutesAgo * 60_000;
/** `left: false` is a machines.json written before what is left was read. */
const reading = (power: Power, left = true) => ({
  uptimeS: 3 * 86_400,
  load: [3.6, 2, 1] as [number, number, number],
  cpus: 4,
  memPct: 62,
  diskPct: 93,
  ...(left ? { memFreeBytes: 5.4 * 2 ** 30, diskFreeBytes: 40 * 2 ** 30 } : {}),
  power,
});
const machine = (over: Partial<MachineState>): MachineState => ({
  name: "fedora",
  kind: "linux",
  battery: true,
  up: true,
  checkedAt: at(1),
  seenAt: at(1),
  misses: 0,
  why: null,
  reading: null,
  spec: null,
  specNote: null,
  ...over,
});
const MBP = {
  model: "Apple MacBookPro16,1",
  cpu: "i9-9880H",
  cores: 8,
  threads: 16,
  memBytes: 33_337_720_832,
  diskBytes: 569_202_327_552,
  os: "Fedora 44",
};

/** A collection: a charging laptop, a laptop on battery at 15%, the Mac mini, a ping-only one, one gone. */
const SAMPLE: MachinesFile = {
  at: at(1),
  machines: [
    machine({ reading: reading({ ac: true, pct: 96, charging: true, minutes: 30 }), spec: MBP }),
    machine({
      name: "ubuntu",
      reading: reading({ ac: false, pct: 15, charging: false, minutes: 95 }, false),
      spec: MBP,
    }),
    machine({
      name: "Mac mini",
      kind: "mac",
      battery: false,
      reading: reading({ ac: true, pct: null, charging: false, minutes: null }),
    }),
    machine({ name: "omarchy", kind: "ping", battery: false, specNote: "LG 14ZD980-TX56K · Omarchy" }),
    machine({
      name: "bokdora<b>",
      up: false,
      misses: 4,
      seenAt: at(5),
      why: "exit 255: no route",
      reading: null,
      spec: { ...MBP, model: "LG <script>", cores: null, threads: null },
      specNote: "never shown: a read spec wins",
    }),
  ],
};

function stateIn(home: string, f: MachinesFile = SAMPLE): void {
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(join(home, "state", "machines.json"), JSON.stringify(f));
}

const cardOf = (html: string, id: string): string => {
  const from = html.indexOf(`id="mc-${id}"`);
  return html.slice(from, html.indexOf("</article>", from));
};

test("the 머신 tab: a card per computer with its state, bars, battery words and time left", async () => {
  const s = start();
  stateIn(s.home);
  const html = await (await fetch(`${s.url}/?tab=machines`, { headers: tailnet() })).text();
  expect(html).toContain('<a class="tab on" href="/?tab=machines">머신</a>');
  const list = html.slice(0, html.indexOf('<main class="pane">'));
  expect(list).toContain("머신 5 · 켜짐 4");
  const fedora = cardOf(list, "fedora");
  expect(fedora).toContain('<span class="ast l-done">켜짐</span>');
  expect(fedora).toContain(
    '</header><p class="mch">Apple MacBookPro16,1 · i9-9880H 8코어 16스레드 · 32GB · 디스크 530GB · Fedora 44</p>',
  );
  // The hardware line already says the cores.
  expect(fedora).toContain('<p class="mcm">확인 1분 전 · 켜진 지 3일</p>');
  expect(cardOf(list, "Mac mini")).toContain("켜진 지 3일 · 코어 4");
  expect(cardOf(list, "Mac mini")).not.toContain('class="mch"');
  expect(fedora).toContain(
    '<i class="bad" style="--v:90%" role="img" aria-label="load 90%"></i><em>3.60 / 2.00 / 1.00</em>',
  );
  expect(fedora).toContain(
    '<i class="bad" style="--v:93%" role="img" aria-label="디스크 93%"></i><em>남은 40GB / 530GB</em>',
  );
  expect(fedora).toContain('aria-label="메모리 62%"></i><em>남은 5.4GB / 32GB</em>');
  // An old machines.json (ubuntu), or no total known (Mac mini, no spec): the % as before.
  expect(cardOf(list, "ubuntu")).toContain('aria-label="메모리 62%"></i><em>62%</em>');
  expect(cardOf(list, "ubuntu")).toContain('aria-label="디스크 93%"></i><em>93%</em>');
  expect(cardOf(list, "Mac mini")).toContain('aria-label="디스크 93%"></i><em>93%</em>');
  expect(fedora).toContain("🔋 96%</b> <span>· 충전 중 · 다 차기까지 30분</span>");
  expect(cardOf(list, "ubuntu")).toContain(
    '<b class="low">🔋 15%</b> <span>· 배터리로 돌아가는 중 · 충전기 없음 · 남은 시간 1시간 35분</span>',
  );
  expect(cardOf(list, "Mac mini")).toContain("<b>배터리 없음</b> <span>· 전원 연결</span>");
  const ping = cardOf(list, "omarchy");
  expect(ping).toContain("tailscale 로만 확인");
  expect(ping).toContain('<p class="mch">LG 14ZD980-TX56K · Omarchy</p>');
  expect(ping).not.toContain('class="mcb"');
  const gone = cardOf(list, "bokdora&lt;b&gt;");
  expect(list).toContain('<article class="mca off" id="mc-bokdora&lt;b&gt;">');
  expect(gone).toContain('<span class="ast l-unknown">안 보임 4번째</span>');
  expect(gone).toContain("마지막으로 보인 때 5분 전");
  expect(gone).toContain('<p class="mch">LG &lt;script&gt; · i9-9880H · 32GB');
  expect(gone).not.toContain("never shown");
  expect(html).not.toContain("LG <script>");
  expect(html).not.toContain("bokdora<b>");
  // The desktop pane holds the same cards in its grid; no composer or detail panel on this tab.
  expect(html.slice(html.indexOf('<main class="pane">'))).toContain('<div class="mcd">');
  expect(html).not.toContain('name="text"');
});

test("no collection yet, or one the timer stopped writing: the tab says so", async () => {
  const s = start();
  expect(await (await fetch(`${s.url}/?tab=machines`, { headers: tailnet() })).text()).toContain(
    "머신 상태가 아직 없어요",
  );
  stateIn(s.home, { ...SAMPLE, at: at(12) });
  expect(await (await fetch(`${s.url}/?tab=machines`, { headers: tailnet() })).text()).toContain(
    "마지막 수집이 12분 전이에요. 타이머가 멈췄을 수 있어요.",
  );
});

test("read like every other tab: a reader who may not write still sees it, an unknown host gets nothing", async () => {
  const s = start();
  stateIn(s.home);
  const html = await (
    await fetch(`${s.url}/?tab=machines`, { headers: { host: HOST, "x-forwarded-for": PHONE } })
  ).text();
  expect(html).toContain('<span class="rob"');
  expect(html).toContain('id="mc-fedora"');
  expect((await fetch(`${s.url}/?tab=machines`, { headers: tailnet({ host: "evil.example" }) })).status).toBe(403);
});
