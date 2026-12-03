import { expect, test } from "bun:test";
import { linuxPower, macPower, parseLinux, parseMac } from "../src/machines.ts";
import { cpuName, linuxSpec, macSpec, sizeText, specLine } from "../src/machines-spec.ts";

/** What LINUX_SCRIPT printed on the ubuntu laptop (ADP1 + BAT1, plugged in, full). */
const UBUNTU = `@@UPTIME
28644.73 95941.08
@@LOAD
0.33 0.50 0.63 1/586 709618
@@CPUS
4
@@MEM
MemTotal:        8044396 kB
MemAvailable:    5314896 kB
@@DISK
/dev/sda2        121969296 101059016  14668440      88% /
@@MODEL
SAMSUNG ELECTRONICS CO., LTD.
910S3L/911S3L
@@CPU
model name	: Intel(R) Core(TM) i5-6200U CPU @ 2.30GHz
cpu cores	: 2
@@OS
PRETTY_NAME="Ubuntu 24.04.5 LTS"
@@PS
POWER_SUPPLY_NAME=ADP1
POWER_SUPPLY_TYPE=Mains
POWER_SUPPLY_ONLINE=1
@@PS
POWER_SUPPLY_NAME=BAT1
POWER_SUPPLY_TYPE=Battery
POWER_SUPPLY_STATUS=Not charging
POWER_SUPPLY_PRESENT=1
POWER_SUPPLY_CURRENT_NOW=0
POWER_SUPPLY_CHARGE_FULL=3700000
POWER_SUPPLY_CHARGE_NOW=3626000
POWER_SUPPLY_CAPACITY=98
`;

test("a linux reading: uptime, load, cores, memory and disk use, and the charger and battery", () => {
  expect(parseLinux(UBUNTU)).toEqual({
    uptimeS: 28644.73,
    load: [0.33, 0.5, 0.63],
    cpus: 4,
    memPct: 34,
    diskPct: 88,
    memFreeBytes: 5314896 * 1024,
    diskFreeBytes: 14668440 * 1024,
    power: { ac: true, pct: 98, charging: false, minutes: null },
  });
});

test("linux memory left: MemAvailable, or free plus buffers and cache on a kernel without it; % from the same bytes", () => {
  const old = parseLinux(
    "@@LOAD\n0 0 0\n@@MEM\nMemTotal:  1000000 kB\nMemFree:  100000 kB\nBuffers:  50000 kB\nCached:  250000 kB\nSwapCached:  9 kB\n",
  );
  expect(old).toMatchObject({ memFreeBytes: 400000 * 1024, memPct: 60 });
});

test("the battery's time: to empty on battery (energy or charge counters), to full charging; a mouse is not it", () => {
  const unplugged = [
    "POWER_SUPPLY_NAME=ACAD\nPOWER_SUPPLY_TYPE=Mains\nPOWER_SUPPLY_ONLINE=0",
    "POWER_SUPPLY_NAME=hidpp_battery_0\nPOWER_SUPPLY_TYPE=Battery\nPOWER_SUPPLY_SCOPE=Device\nPOWER_SUPPLY_CAPACITY=5",
    "POWER_SUPPLY_NAME=BAT0\nPOWER_SUPPLY_TYPE=Battery\nPOWER_SUPPLY_STATUS=Discharging\nPOWER_SUPPLY_ENERGY_NOW=30000000\nPOWER_SUPPLY_ENERGY_FULL=50000000\nPOWER_SUPPLY_POWER_NOW=10000000\nPOWER_SUPPLY_CAPACITY=60",
  ];
  expect(linuxPower(unplugged)).toEqual({ ac: false, pct: 60, charging: false, minutes: 180 });
  const charging = [
    "POWER_SUPPLY_TYPE=USB\nPOWER_SUPPLY_ONLINE=1",
    "POWER_SUPPLY_TYPE=Mains\nPOWER_SUPPLY_ONLINE=0",
    "POWER_SUPPLY_TYPE=Battery\nPOWER_SUPPLY_STATUS=Charging\nPOWER_SUPPLY_CHARGE_NOW=2000000\nPOWER_SUPPLY_CHARGE_FULL=4000000\nPOWER_SUPPLY_CURRENT_NOW=1000000\nPOWER_SUPPLY_CAPACITY=50",
  ];
  expect(linuxPower(charging)).toEqual({ ac: true, pct: 50, charging: true, minutes: 120 });
  // No charger listed: discharging still says the charger has no power; a desktop has neither.
  expect(linuxPower([unplugged[2]!])?.ac).toBe(false);
  expect(linuxPower([])).toBeNull();
});

test("a linux computer's hardware: DMI vendor and model, the CPU's short name, cores, memory, disk, the OS", () => {
  const spec = linuxSpec(UBUNTU)!;
  expect(spec).toEqual({
    model: "SAMSUNG 910S3L/911S3L",
    cpu: "i5-6200U",
    cores: 2,
    threads: 4,
    memBytes: 8044396 * 1024,
    diskBytes: 121969296 * 1024,
    os: "Ubuntu 24.04.5 LTS",
  });
  expect(specLine(spec)).toBe(
    "SAMSUNG 910S3L/911S3L · i5-6200U 2코어 4스레드 · 8GB · 디스크 116GB · Ubuntu 24.04.5 LTS",
  );
  // A vendor already in the product name is not said twice; Fedora's edition and "Linux" are dropped.
  const fedora = linuxSpec(
    `@@MODEL\nApple Inc.\nMacBookPro16,1\n@@OS\nPRETTY_NAME="Fedora Linux 44 (Workstation Edition)"\n`,
  );
  expect(fedora).toMatchObject({ model: "Apple MacBookPro16,1", os: "Fedora 44" });
  expect(linuxSpec("@@MODEL\nLG Electronics\nLG 15UD470-GX50K\n")?.model).toBe("LG 15UD470-GX50K");
});

test("cores are physical, threads logical: both when they differ, one count when equal or one is unknown", () => {
  const fedora = linuxSpec(
    "@@CPUS\n16\n@@CPU\nmodel name\t: Intel(R) Core(TM) i9-9880H CPU @ 2.30GHz\ncpu cores\t: 8\n",
  )!;
  expect(fedora).toMatchObject({ cores: 8, threads: 16 });
  expect(specLine(fedora)).toBe("i9-9880H 8코어 16스레드");
  expect(specLine({ ...fedora, threads: 8 })).toBe("i9-9880H 8코어");
  // No `cpu cores` (some ARM kernels): nproc is all there is.
  expect(specLine({ ...fedora, cores: null })).toBe("i9-9880H 16코어");
});

test("CPU names: the marketing words and the clock go, the model stays", () => {
  expect(cpuName("Intel(R) Core(TM) i9-9880H CPU @ 2.30GHz")).toBe("i9-9880H");
  expect(cpuName("AMD Ryzen 7 5800U with Radeon Graphics")).toBe("AMD Ryzen 7 5800U");
  expect(cpuName("Apple M2 Pro")).toBe("Apple M2 Pro");
  expect(cpuName("Intel(R) Celeron(R) N4020 CPU @ 1.10GHz")).toBe("Celeron N4020");
});

test("a broken or partial answer reads as unknown values, never as numbers it did not print", () => {
  const r = parseLinux("@@LOAD\nbusy\n@@MEM\n@@DISK\n");
  expect(r).toEqual({
    uptimeS: null,
    load: null,
    cpus: null,
    memPct: null,
    diskPct: null,
    memFreeBytes: null,
    diskFreeBytes: null,
    power: null,
  });
  expect(linuxSpec("@@LOAD\nbusy\n@@MEM\n@@DISK\n@@MODEL\n@@CPU\n@@OS\n")).toBeNull();
  expect(macSpec("@@LOAD\nbusy\n")).toBeNull();
});

/** What MAC_SCRIPT printed on the Mac mini (no battery, on AC). */
const MINI = `@@BOOT
{ sec = 1796265982, usec = 433960 } Thu Dec  3 11:46:22 2026
@@NOW
1796291662
@@LOAD
{ 1.39 1.34 1.41 }
@@CPUS
10
@@MEMSIZE
17179869184
@@VM
Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                9023.
Pages active:                            349279.
Pages wired down:                        111752.
Pages occupied by compressor:            195964.
@@DISK
/dev/disk3s5   965595304 512000000 211067504    71%    /System/Volumes/Data
@@PMSET
Now drawing from 'AC Power'
@@MODEL
Mac14,12
@@CPU
Apple M2 Pro
@@CORES
10
10
@@OS
15.7.4
`;

test("a Mac reading: uptime from the boot time, vm_stat pages for memory, the data volume, pmset for power", () => {
  expect(parseMac(MINI)).toEqual({
    uptimeS: 25680,
    load: [1.39, 1.34, 1.41],
    cpus: 10,
    memPct: 63,
    // APFS volumes share the container: in use is size minus available (78%), not df's own capacity column (71%).
    diskPct: 78,
    memFreeBytes: 17179869184 - (349279 + 111752 + 195964) * 16384,
    diskFreeBytes: 211067504 * 512,
    power: { ac: true, pct: null, charging: false, minutes: null },
  });
});

test("a Mac's hardware: hw.model, the CPU brand, hw.memsize, the data volume in 512-byte blocks, sw_vers", () => {
  const spec = macSpec(MINI)!;
  expect(spec).toEqual({
    model: "Mac14,12",
    cpu: "Apple M2 Pro",
    cores: 10,
    threads: 10,
    memBytes: 17179869184,
    diskBytes: 965595304 * 512,
    os: "macOS 15.7.4",
  });
  expect(specLine(spec)).toBe("Mac14,12 · Apple M2 Pro 10코어 · 16GB · 디스크 460GB · macOS 15.7.4");
});

test("pmset on a MacBook: on battery with time left, charging, and no estimate yet", () => {
  const on = (line: string, from = "Battery Power") =>
    macPower(`Now drawing from '${from}'\n -InternalBattery-0 (id=1234567)\t${line}`);
  expect(on("18%; discharging; 1:05 remaining present: true")).toEqual({
    ac: false,
    pct: 18,
    charging: false,
    minutes: 65,
  });
  expect(on("40%; charging; 2:10 remaining present: true", "AC Power")).toEqual({
    ac: true,
    pct: 40,
    charging: true,
    minutes: 130,
  });
  expect(on("77%; discharging; (no estimate) present: true").minutes).toBeNull();
  expect(on("100%; charged; 0:00 remaining present: true", "AC Power")).toEqual({
    ac: true,
    pct: 100,
    charging: false,
    minutes: null,
  });
});

test("sizes: one decimal under 10GB, whole GB up to 1TB, TB with one decimal from there; memory rounds up", () => {
  const GB = 2 ** 30;
  expect(sizeText(5.4 * GB)).toBe("5.4GB");
  expect(sizeText(0.3 * GB)).toBe("0.3GB");
  expect(sizeText(12.3 * GB)).toBe("12GB");
  expect(sizeText(530.4 * GB)).toBe("530GB");
  expect(sizeText(1.83 * 1024 * GB)).toBe("1.8TB");
  expect(sizeText(31.05 * GB, true)).toBe("32GB");
});
