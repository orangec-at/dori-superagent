import { num, part, parts } from "./machines.ts";

/**
 * The hardware as read: `model` the vendor's model, `cpu` its short name, `cores` physical and `threads` logical
 * CPUs, total memory and root (data) disk.
 */
export type Spec = {
  model: string | null;
  cpu: string | null;
  cores: number | null;
  threads: number | null;
  memBytes: number | null;
  diskBytes: number | null;
  os: string | null;
};

/** `df -P` line: the size column, in blocks of `block` bytes (1024 on linux, 512 on a Mac). */
const diskSize = (s: string | null, block: number): number | null => {
  const n = num((s ?? "").trim().split(/\s+/)[1]);
  return n === null ? null : n * block;
};
/** "Intel(R) Core(TM) i9-9880H CPU @ 2.30GHz" → "i9-9880H"; "Apple M2 Pro" stays. */
export const cpuName = (s: string): string =>
  s
    .replace(/\((R|TM)\)/gi, "")
    .replace(/\s+(CPU\s*)?@.*$/i, "")
    .replace(/\s+with\s.*$/i, "")
    .replace(/^Intel\s+(Core\s+)?/i, "")
    .replace(/\s+CPU$/i, "")
    .replace(/\s+/g, " ")
    .trim();
const text = (s: string | null | undefined): string | null => (s?.trim() ? s.trim() : null);
const specOf = (s: Spec): Spec | null => (Object.values(s).some((v) => v !== null) ? s : null);

/**
 * A size in GB (2^30 bytes): one decimal under 10GB, TB with one decimal from 1TB. `up` rounds up to whole GB, for
 * memory: it reads a little under what is installed (the kernel keeps some), so this gives the size sold.
 */
export function sizeText(b: number, up = false): string {
  const gb = b / 2 ** 30;
  if (gb >= 1024) return `${(gb / 1024).toFixed(1)}TB`;
  if (up) return `${Math.ceil(gb)}GB`;
  return gb < 10 ? `${gb.toFixed(1)}GB` : `${Math.round(gb)}GB`;
}

/** The hardware line of a card and of `dori machines collect`: "Apple MacBookPro16,1 · i9-9880H 16코어 · 32GB · …". */
export function specLine(s: Spec): string {
  const count = s.cores && s.threads && s.threads !== s.cores ? `${s.cores}코어 ${s.threads}스레드` : null;
  const cores = s.cores ?? s.threads;
  const cpu = [s.cpu, count ?? (cores ? `${cores}코어` : null)].filter(Boolean).join(" ");
  return [
    s.model,
    cpu || null,
    s.memBytes ? sizeText(s.memBytes, true) : null,
    s.diskBytes ? `디스크 ${sizeText(s.diskBytes)}` : null,
    s.os,
  ]
    .filter(Boolean)
    .join(" · ");
}
/**
 * The linux script's hardware: DMI vendor and product, the first CPU's model name and `cpu cores` (physical; nproc
 * counts threads), os-release's PRETTY_NAME.
 */
export function linuxSpec(stdout: string): Spec | null {
  const all = parts(stdout);
  const [vendor, product] = (part(all, "MODEL") ?? "").split("\n").map((l) => l.trim());
  const brand = vendor?.split(/\s+/)[0];
  const model = product ? (brand && !product.startsWith(brand) ? `${brand} ${product}` : product) : null;
  const cpuinfo = part(all, "CPU") ?? "";
  const cpu = /model name\s*:\s*(.+)/.exec(cpuinfo)?.[1];
  const pretty = /PRETTY_NAME="?([^"\n]*)"?/.exec(part(all, "OS") ?? "")?.[1];
  const kb = num(/MemTotal:\s+(\d+)/.exec(part(all, "MEM") ?? "")?.[1]);
  return specOf({
    model,
    cpu: cpu ? text(cpuName(cpu)) : null,
    cores: num(/cpu cores\s*:\s*(\d+)/.exec(cpuinfo)?.[1]),
    threads: num(part(all, "CPUS")),
    memBytes: kb === null ? null : kb * 1024,
    diskBytes: diskSize(part(all, "DISK"), 1024),
    // "Fedora Linux 44 (Workstation Edition)" → "Fedora 44".
    os: text(pretty?.replace(/\s*\(.*\)\s*/, " ").replace(/\sLinux\b/, "")),
  });
}

/** The Mac script's hardware: hw.model, the CPU brand, the data volume's size (512-byte blocks), sw_vers. */
export function macSpec(stdout: string): Spec | null {
  const all = parts(stdout);
  const cpu = part(all, "CPU");
  const version = text(part(all, "OS"));
  const [physical, logical] = (part(all, "CORES") ?? "").split("\n");
  return specOf({
    model: text(part(all, "MODEL")),
    cpu: cpu ? text(cpuName(cpu)) : null,
    cores: num(physical),
    threads: num(logical),
    memBytes: num(part(all, "MEMSIZE")),
    diskBytes: diskSize(part(all, "DISK"), 512),
    os: version ? `macOS ${version}` : null,
  });
}
