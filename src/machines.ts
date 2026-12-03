import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The computers the 머신 tab shows, from DORI_HOME/board.json `machines`: `list`, one entry per computer — `name`,
 * `kind` (linux: /proc and /sys/class/power_supply; mac: sysctl, vm_stat and pmset; ping: only whether
 * `tailscale ping <ping>` answers), `ssh` (the ssh target; absent: this computer), `battery` (a laptop), `spec`
 * (the hardware written by hand, shown only while nothing was read: a ping entry has no ssh) — and
 * `alertTo`, the Discord channel the power alerts go to (absent: no alerts). The office tab's `office.remotes` is a
 * separate list; this one never changes it.
 */
export type MachineKind = "linux" | "mac" | "ping";
export type Machine = {
  name: string;
  kind: MachineKind;
  ssh: string | null;
  ping: string | null;
  battery: boolean;
  spec: string | null;
};
export type MachinesConfig = { list: Machine[]; alertTo: string | null };

/**
 * Battery and charger: `ac` the charger has power (null: unknown), `minutes` to empty on battery or to full charging.
 * A reading's `memFreeBytes` / `diskFreeBytes` are what is left, read as bytes; `memPct` / `diskPct` come from the same
 * numbers and the totals (the spec's `memBytes` / `diskBytes`), so the bar and its words agree. A machines.json written
 * before these were read has no `memFreeBytes` / `diskFreeBytes`.
 */
export type Power = { ac: boolean | null; pct: number | null; charging: boolean; minutes: number | null };
export type Reading = {
  uptimeS: number | null;
  load: [number, number, number] | null;
  cpus: number | null;
  memPct: number | null;
  diskPct: number | null;
  memFreeBytes?: number | null;
  diskFreeBytes?: number | null;
  power: Power | null;
};

const NAME = /^[^\n<>]{1,40}$/;
const HOST = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,99}$/;
const CHANNEL = /^\d{5,30}$/;
const SPEC = /^[^\n]{1,120}$/;

const str = (v: unknown, ok: RegExp): string | null => (typeof v === "string" && ok.test(v.trim()) ? v.trim() : null);

/** board.json `machines`; an entry without a usable name, or a ping entry without a host, is skipped. */
export function machinesConfig(home: string): MachinesConfig {
  const none: MachinesConfig = { list: [], alertTo: null };
  const path = join(home, "board.json");
  if (!existsSync(path)) return none;
  let raw: { list?: unknown; alertTo?: unknown } | undefined;
  try {
    raw = (JSON.parse(readFileSync(path, "utf8")) as { machines?: typeof raw }).machines;
  } catch {
    return none;
  }
  if (!raw || typeof raw !== "object") return none;
  const list = (Array.isArray(raw.list) ? raw.list : []).flatMap((v: Record<string, unknown>) => {
    const name = str(v?.["name"], NAME);
    const kind: MachineKind = v?.["kind"] === "mac" || v?.["kind"] === "ping" ? v["kind"] : "linux";
    const ping = str(v?.["ping"], HOST);
    if (!name || (kind === "ping" && !ping)) return [];
    return [{ name, kind, ssh: str(v["ssh"], HOST), ping, battery: v["battery"] === true, spec: str(v["spec"], SPEC) }];
  });
  return { list, alertTo: str(raw.alertTo, CHANNEL) };
}

/** One shell command for a linux computer: each part after an @@ marker line; nothing reads a secret or the environment. */
export const LINUX_SCRIPT = [
  "echo @@UPTIME; cat /proc/uptime",
  "echo @@LOAD; cat /proc/loadavg",
  "echo @@CPUS; nproc",
  "echo @@MEM; grep -E '^(MemTotal|MemAvailable|MemFree|Buffers|Cached):' /proc/meminfo",
  "echo @@DISK; df -P / | tail -n 1",
  "echo @@MODEL; cat /sys/class/dmi/id/sys_vendor /sys/class/dmi/id/product_name 2>/dev/null",
  "echo @@CPU; grep -E '^(model name|cpu cores)' /proc/cpuinfo | head -n 2",
  "echo @@OS; grep '^PRETTY_NAME=' /etc/os-release",
  'for d in /sys/class/power_supply/*; do [ -r "$d/uevent" ] && { echo @@PS; cat "$d/uevent"; }; done',
].join("\n");

/** The same for a Mac. The disk is the data volume: `/` there is the sealed system snapshot. */
export const MAC_SCRIPT = [
  "echo @@BOOT; sysctl -n kern.boottime; echo @@NOW; date +%s",
  "echo @@LOAD; sysctl -n vm.loadavg",
  "echo @@CPUS; sysctl -n hw.ncpu",
  "echo @@MEMSIZE; sysctl -n hw.memsize",
  "echo @@VM; vm_stat",
  "echo @@DISK; (df -P /System/Volumes/Data 2>/dev/null || df -P /) | tail -n 1",
  "echo @@PMSET; pmset -g ps",
  "echo @@MODEL; sysctl -n hw.model",
  "echo @@CPU; sysctl -n machdep.cpu.brand_string",
  "echo @@CORES; sysctl -n hw.physicalcpu hw.logicalcpu",
  "echo @@OS; sw_vers -productVersion",
].join("\n");

/** The parts of a script's output by marker; a marker that came twice keeps every part. */
export const parts = (stdout: string): [string, string][] =>
  stdout
    .split(/^@@/m)
    .slice(1)
    .map((p) => {
      const nl = p.indexOf("\n");
      return [(nl < 0 ? p : p.slice(0, nl)).trim(), nl < 0 ? "" : p.slice(nl + 1).trim()];
    });
export const part = (all: [string, string][], key: string): string | null => all.find(([k]) => k === key)?.[1] ?? null;
export const num = (s: string | null | undefined): number | null => {
  const n = s === null || s === undefined ? Number.NaN : Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
};
/** What is left and the share in use, from one total and one free count. */
const room = (total: number | null, free: number | null): { free: number | null; pct: number | null } =>
  total && total > 0 && free !== null
    ? { free, pct: Math.round(((total - free) / total) * 100) }
    : { free: null, pct: null };
const loadOf = (s: string | null): [number, number, number] | null => {
  const [a, b, c] = (s ?? "").replace(/[{}]/g, " ").trim().split(/\s+/).map(Number);
  return a !== undefined && b !== undefined && c !== undefined && [a, b, c].every(Number.isFinite) ? [a, b, c] : null;
};
/** `df -P` line: size and available, in blocks of `block` bytes (1024 on linux, 512 on a Mac). */
const diskOf = (s: string | null, block: number): { free: number | null; pct: number | null } => {
  const m = /\s(\d+)\s+\d+\s+(\d+)\s+\d+%\s/.exec(`${s ?? ""} `);
  return room(m ? Number(m[1]) * block : null, m ? Number(m[2]) * block : null);
};
/** One /sys/class/power_supply uevent as its POWER_SUPPLY_ keys. */
const uevent = (text: string): Record<string, string> =>
  Object.fromEntries(
    text.split("\n").flatMap((l) => {
      const m = /^POWER_SUPPLY_([A-Z_]+)=(.*)$/.exec(l.trim());
      return m ? [[m[1]!, m[2]!.trim()]] : [];
    }),
  );

/** The charger (any Mains or USB supply online) and the system battery; null when the computer has neither. */
export function linuxPower(uevents: string[]): Power | null {
  const all = uevents.map(uevent);
  const chargers = all.filter((u) => u["TYPE"] === "Mains" || u["TYPE"] === "USB");
  const bat = all.find((u) => u["TYPE"] === "Battery" && u["SCOPE"] !== "Device" && u["PRESENT"] !== "0");
  if (!bat && !chargers.length) return null;
  const ac = chargers.length ? chargers.some((u) => u["ONLINE"] === "1") : null;
  if (!bat) return { ac, pct: null, charging: false, minutes: null };
  const status = bat["STATUS"] ?? "";
  const charging = status === "Charging";
  const [now, full, rate] = bat["ENERGY_NOW"]
    ? [num(bat["ENERGY_NOW"]), num(bat["ENERGY_FULL"]), num(bat["POWER_NOW"])]
    : [num(bat["CHARGE_NOW"]), num(bat["CHARGE_FULL"]), num(bat["CURRENT_NOW"])];
  const left = charging && full !== null && now !== null ? full - now : status === "Discharging" ? now : null;
  const minutes = left !== null && rate ? Math.round((left / Math.abs(rate)) * 60) : null;
  return { ac: ac ?? (status === "Discharging" ? false : null), pct: num(bat["CAPACITY"]), charging, minutes };
}

export function parseLinux(stdout: string): Reading {
  const all = parts(stdout);
  const mem = part(all, "MEM") ?? "";
  const kb = (k: string): number | null => num(new RegExp(`^${k}:\\s+(\\d+)`, "m").exec(mem)?.[1]);
  // MemAvailable is the kernel's own estimate (3.14+); before it, free plus the caches it can drop.
  const avail = kb("MemAvailable") ?? ((kb("MemFree") ?? 0) + (kb("Buffers") ?? 0) + (kb("Cached") ?? 0) || null);
  const total = kb("MemTotal");
  const memory = room(total === null ? null : total * 1024, avail === null ? null : avail * 1024);
  const disk = diskOf(part(all, "DISK"), 1024);
  return {
    uptimeS: num(part(all, "UPTIME")?.split(/\s+/)[0]),
    load: loadOf(part(all, "LOAD")?.split(/\s+/).slice(0, 3).join(" ") ?? null),
    cpus: num(part(all, "CPUS")),
    memPct: memory.pct,
    diskPct: disk.pct,
    memFreeBytes: memory.free,
    diskFreeBytes: disk.free,
    power: linuxPower(all.filter(([k]) => k === "PS").map(([, v]) => v)),
  };
}

/** `pmset -g ps`: the source drawn from and, on a MacBook, the internal battery's line. */
export function macPower(text: string): Power {
  const ac = /drawing from 'AC Power'/.test(text) ? true : /drawing from 'Battery Power'/.test(text) ? false : null;
  const line = text.split("\n").find((l) => /InternalBattery/.test(l));
  if (!line) return { ac, pct: null, charging: false, minutes: null };
  const status = /\d+%;\s*([^;]+);/.exec(line)?.[1]?.trim() ?? "";
  const hm = /(\d+):(\d+) remaining/.exec(line);
  return {
    ac,
    pct: num(/(\d+)%/.exec(line)?.[1]),
    charging: status === "charging" || status === "finishing charge",
    minutes: hm && !(hm[1] === "0" && hm[2] === "00") ? Number(hm[1]) * 60 + Number(hm[2]) : null,
  };
}

export function parseMac(stdout: string): Reading {
  const all = parts(stdout);
  const vm = part(all, "VM") ?? "";
  const page = num(/page size of (\d+) bytes/.exec(vm)?.[1]) ?? 4096;
  const pages = (k: string): number => num(new RegExp(`${k}:\\s+(\\d+)`).exec(vm)?.[1]) ?? 0;
  const used = (pages("Pages active") + pages("Pages wired down") + pages("Pages occupied by compressor")) * page;
  const boot = num(/sec = (\d+)/.exec(part(all, "BOOT") ?? "")?.[1]);
  const now = num(part(all, "NOW"));
  const size = num(part(all, "MEMSIZE"));
  // Left is what active, wired and compressed pages do not hold (free, inactive, speculative): the same split as memPct.
  const memory = room(size, size === null ? null : Math.max(0, size - used));
  const disk = diskOf(part(all, "DISK"), 512);
  return {
    uptimeS: boot !== null && now !== null ? now - boot : null,
    load: loadOf(part(all, "LOAD")),
    cpus: num(part(all, "CPUS")),
    memPct: memory.pct,
    diskPct: disk.pct,
    memFreeBytes: memory.free,
    diskFreeBytes: disk.free,
    power: macPower(part(all, "PMSET") ?? ""),
  };
}
