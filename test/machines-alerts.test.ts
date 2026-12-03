import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type AlertMark, alertFor, GONE_AFTER } from "../src/machines-alerts.ts";
import { collectMachines, type MachineState } from "../src/machines-collect.ts";
import { machinesConfig, type Power } from "../src/machines.ts";
import type { Exec } from "../src/runtime/exec.ts";

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

const laptop = (power: Power | null, up = true, misses = 0): MachineState => ({
  name: "ubuntu",
  kind: "linux",
  battery: true,
  up,
  checkedAt: 0,
  seenAt: 0,
  misses,
  why: null,
  reading: up ? { uptimeS: 1, load: [0, 0, 0], cpus: 4, memPct: 1, diskPct: 1, power } : null,
  spec: null,
  specNote: null,
});
const plugged: Power = { ac: true, pct: 90, charging: true, minutes: null };
const unplugged = (pct: number): Power => ({ ac: false, pct, charging: false, minutes: 95 });

/** Feeds the states in order, keeping each mark as the collector does after a send; returns what was sent. */
const run = (states: MachineState[], mark: AlertMark = {}): (string | null)[] =>
  states.map((m) => {
    const r = alertFor(m, mark);
    mark = r.mark;
    return r.text;
  });

test("the charger losing power is told once, staying unplugged adds nothing, plugging back in is ✅", () => {
  expect(
    run([laptop(plugged), laptop(unplugged(64)), laptop(unplugged(63)), laptop(unplugged(62)), laptop(plugged)]),
  ).toEqual([
    null,
    "⚠️ ubuntu 충전기 전기 끊김, 배터리 64%, 남은 시간 1시간 35분",
    null,
    null,
    "✅ ubuntu 충전 중(충전기 다시 연결), 배터리 90%",
  ]);
  // The first reading only records the charger: a collector started on battery does not cry wolf.
  expect(run([laptop(unplugged(50)), laptop(unplugged(49))])).toEqual([null, null]);
});

test("a battery under 20% on battery is told once; the cut itself, when already low, says it in one message", () => {
  expect(run([laptop(unplugged(25)), laptop(unplugged(19)), laptop(unplugged(12))], { ac: "off" })).toEqual([
    null,
    "⚠️ ubuntu 배터리 19% (20% 아래, 충전기 없음), 남은 시간 1시간 35분",
    null,
  ]);
  expect(run([laptop(unplugged(15)), laptop(unplugged(14))], { ac: "on" })).toEqual([
    "⚠️ ubuntu 충전기 전기 끊김, 배터리 15%, 남은 시간 1시간 35분",
    null,
  ]);
});

test(`unseen ${GONE_AFTER} times in a row is told once; coming back says ✅ 다시 켜짐`, () => {
  const off = (n: number) => laptop(null, false, n);
  expect(run([off(1), off(2), off(3), off(4), off(5), laptop(plugged)])).toEqual([
    null,
    null,
    "⚠️ ubuntu 안 보여요(전원·네트워크 확인)",
    null,
    null,
    "✅ ubuntu 다시 켜짐",
  ]);
  // One or two misses (a slow ssh) are never told, nor is the return from them.
  expect(run([off(1), off(2), laptop(plugged)])).toEqual([null, null, null]);
});

/** A DORI_HOME with board.json machines: ubuntu over ssh, bokdora over ssh, omarchy by tailscale ping. */
function home(): string {
  const h = mkdtempSync(join(tmpdir(), "dori-machines-"));
  roots.push(h);
  const list = [
    { name: "ubuntu", kind: "linux", ssh: "ubuntu", battery: true },
    { name: "bokdora", kind: "linux", ssh: "bokdora", battery: true },
    { name: "omarchy", kind: "ping", ping: "omarchy", spec: "LG 14ZD980 · Omarchy" },
    { name: "bad<script>", ssh: "x" },
  ];
  writeFileSync(
    join(h, "board.json"),
    JSON.stringify({ office: { remotes: [] }, machines: { list, alertTo: "1469145292145164571" } }),
  );
  return h;
}

const SAMPLE = (ac: 0 | 1, pct: number) =>
  `@@UPTIME\n100 1\n@@LOAD\n0.5 0.5 0.5 1/1 1\n@@CPUS\n4\n@@MEM\nMemTotal: 100 kB\nMemAvailable: 50 kB\n@@DISK\n/dev/x 1 1 1 10% /\n@@PS\nPOWER_SUPPLY_TYPE=Mains\nPOWER_SUPPLY_ONLINE=${ac}\n@@PS\nPOWER_SUPPLY_TYPE=Battery\nPOWER_SUPPLY_STATUS=${ac ? "Full" : "Discharging"}\nPOWER_SUPPLY_CAPACITY=${pct}\n`;

/** A fake exec: each host answers what `hosts` says now; every dori-reply call is recorded (code `replyCode`). */
function world() {
  const w = {
    hosts: { ubuntu: SAMPLE(1, 80), bokdora: null as string | null, omarchy: true } as Record<
      string,
      string | boolean | null
    >,
    sent: [] as string[][],
    calls: [] as string[][],
    replyCode: 0,
  };
  const exec: Exec = async (cmd, argv) => {
    w.calls.push([cmd, ...argv]);
    const reply = argv.findIndex((a) => a.endsWith("/bin/dori-reply"));
    if (reply >= 0) {
      w.sent.push(argv.slice(reply + 1));
      return { code: w.replyCode, stdout: "", stderr: w.replyCode ? "discord down" : "" };
    }
    const host = argv.includes("tailscale") ? argv.at(-1)! : argv[argv.indexOf("--") + 1]!;
    const a = w.hosts[host];
    if (a === null) return { code: 255, stdout: "", stderr: `ssh: connect to host ${host}: No route to host` };
    return a === true ? { code: 0, stdout: "pong", stderr: "" } : { code: 0, stdout: String(a), stderr: "" };
  };
  return { w, exec };
}

test("a collection: every computer read side by side, a dead one does not stop the rest, alerts sent once", async () => {
  const h = home();
  const cfg = machinesConfig(h);
  expect(cfg.list.map((m) => m.name)).toEqual(["ubuntu", "bokdora", "omarchy"]);
  const { w, exec } = world();
  const logs: string[] = [];
  const at = (n: number) => ({ now: n * 60_000, alertTo: cfg.alertTo, log: (l: string) => logs.push(l) });
  let f = await collectMachines(exec, h, cfg, at(1));
  expect(f.machines.map((m) => [m.name, m.up, m.misses])).toEqual([
    ["ubuntu", true, 0],
    ["bokdora", false, 1],
    ["omarchy", true, 0],
  ]);
  expect(f.machines[1]!.why).toBe("exit 255: ssh: connect to host bokdora: No route to host");
  expect(f.machines[0]!.reading?.power).toEqual({ ac: true, pct: 80, charging: false, minutes: null });
  expect(f.machines[0]!.spec).toMatchObject({ threads: 4, memBytes: 102_400, diskBytes: 1024 });
  expect(f.machines.map((m) => m.specNote)).toEqual([null, null, "LG 14ZD980 · Omarchy"]);
  expect(f.machines[2]!.spec).toBeNull();
  const ssh = w.calls.find((c) => c.includes("ubuntu"))!;
  expect(ssh.slice(0, 9)).toEqual(["timeout", "-k", "2", "22", "ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=6"]);
  expect(ssh.at(-1)!.startsWith("sh -c '")).toBe(true);
  expect(JSON.parse(readFileSync(join(h, "state", "machines.json"), "utf8"))).toEqual(f);

  await collectMachines(exec, h, cfg, at(2));
  w.hosts["ubuntu"] = SAMPLE(0, 70);
  f = await collectMachines(exec, h, cfg, at(3));
  expect(f.machines[1]).toMatchObject({ up: false, misses: 3, seenAt: null });
  expect(w.sent).toEqual([
    ["1469145292145164571", "⚠️ ubuntu 충전기 전기 끊김, 배터리 70%"],
    ["1469145292145164571", "⚠️ bokdora 안 보여요(전원·네트워크 확인)"],
  ]);
  await collectMachines(exec, h, cfg, at(4));
  expect(w.sent.length).toBe(2);

  // A send that fails is not recorded: the next run sends it again, and only then is it marked.
  w.hosts["bokdora"] = SAMPLE(1, 100);
  w.replyCode = 1;
  await collectMachines(exec, h, cfg, at(5));
  expect(logs.at(-1)).toBe("MACHINES_ALERT_FAILED bokdora (exit 1: discord down)");
  w.replyCode = 0;
  f = await collectMachines(exec, h, cfg, at(6));
  expect(w.sent.slice(2).map((s) => s[1])).toEqual(["✅ bokdora 다시 켜짐", "✅ bokdora 다시 켜짐"]);
  expect(f.machines[1]).toMatchObject({ up: true, misses: 0, seenAt: 6 * 60_000 });
  await collectMachines(exec, h, cfg, at(7));
  expect(w.sent.length).toBe(4);
  expect(JSON.parse(readFileSync(join(h, "state", "machines-alerts.json"), "utf8"))).toEqual({
    ubuntu: { ac: "off", low: false },
    bokdora: { gone: false, ac: "on", low: false },
    omarchy: {},
  });
});

test("an unseen computer keeps the hardware it was last read with", async () => {
  const h = home();
  const { w, exec } = world();
  const at = (n: number) => ({ now: n, alertTo: null, log: () => {} });
  await collectMachines(exec, h, machinesConfig(h), at(1));
  w.hosts["ubuntu"] = null;
  const f = await collectMachines(exec, h, machinesConfig(h), at(2));
  expect(f.machines[0]).toMatchObject({ up: false, reading: null, spec: { threads: 4 } });
});

test("without alertTo nothing is sent and nothing is marked", async () => {
  const h = home();
  const { w, exec } = world();
  w.hosts["bokdora"] = null;
  for (let n = 1; n <= 4; n++)
    await collectMachines(exec, h, machinesConfig(h), { now: n, alertTo: null, log: () => {} });
  expect(w.sent).toEqual([]);
  expect(() => readFileSync(join(h, "state", "machines-alerts.json"))).toThrow();
});
