import { expect, test } from "bun:test";
import { linuxPower, macPower, parseLinux, parseMac } from "../src/machines.ts";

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
    power: { ac: true, pct: 98, charging: false, minutes: null },
  });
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

test("a broken or partial answer reads as unknown values, never as numbers it did not print", () => {
  const r = parseLinux("@@LOAD\nbusy\n@@MEM\n@@DISK\n");
  expect(r).toEqual({ uptimeS: null, load: null, cpus: null, memPct: null, diskPct: null, power: null });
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
`;

test("a Mac reading: uptime from the boot time, vm_stat pages for memory, the data volume, pmset for power", () => {
  expect(parseMac(MINI)).toEqual({
    uptimeS: 25680,
    load: [1.39, 1.34, 1.41],
    cpus: 10,
    memPct: 63,
    diskPct: 71,
    power: { ac: true, pct: null, charging: false, minutes: null },
  });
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
