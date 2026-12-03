# Machines: the board's 머신 tab and power alerts

`dori machines collect` reads every computer once and writes `DORI_HOME/state/machines.json`; the board's `?tab=machines` shows it as cards (the hardware line, on, unseen, last checked, load / memory / disk bars, battery % and what powers it, time left). A systemd user timer runs it every minute. The same run sends a Discord message when a computer's power changes.

## Memory and disk bars

The bar is the share in use; the words beside it say what is left of the total, `남은 5.4GB / 32GB` (one decimal under 10GB, whole GB up to 1TB, then TB: `남은 1.2TB / 1.8TB`). What is left is read in bytes, and the bar's % comes from the same two numbers, so they always agree:

| | linux | mac |
| --- | --- | --- |
| memory left | `MemAvailable` of `/proc/meminfo` (a kernel without it: `MemFree` + `Buffers` + `Cached`) | `hw.memsize` minus active, wired and compressed pages of `vm_stat` |
| disk left | `Avail` of `df -P /` | `Avail` of `df -P` on the data volume |

The totals are the hardware line's (memory rounded up to the size sold). A Mac's data volume shares its APFS container with the other volumes, so in use there is the size minus what is available, which can be more than `df`'s own capacity column. A `machines.json` written before these were read shows the % as before.

## Configuration

`DORI_HOME/board.json`, key `machines` (the 사무실 tab's `office.remotes` is a separate list and is not read or changed):

```json
"machines": {
  "alertTo": "1467164803335196894",
  "list": [
    { "name": "fedora", "kind": "linux", "battery": true },
    { "name": "ubuntu", "kind": "linux", "ssh": "ubuntu", "battery": true },
    { "name": "bokdora", "kind": "linux", "ssh": "bokdora", "battery": true },
    { "name": "Mac mini", "kind": "mac", "ssh": "mac@mac-macmini" },
    { "name": "omarchy", "kind": "ping", "ping": "omarchy", "spec": "LG 14ZD980-TX56K · i5-8250U 4코어 8스레드 · 16GB · 디스크 237GB · Omarchy" }
  ]
}
```

- `kind`: `linux` reads `/proc` (uptime, load, cores, memory) and `/sys/class/power_supply/*/uevent` (any Mains or USB supply online is the charger; the system battery gives %, charging, and the time left from its energy or charge counters). `mac` reads `sysctl`, `vm_stat`, `df` on the data volume and `pmset -g ps`. `ping` only asks `tailscale ping -c 1 --until-direct=false <ping>`: seen or not.
- `ssh`: the ssh target; absent means this computer (`sh -c` here).
- `battery`: a laptop. Its charger and battery are what the alerts watch.
- `spec` (optional text, up to 120 characters): the hardware written by hand. It is shown only when nothing was read, so it is for a `ping` computer (no ssh); a computer the scripts read shows what they read.
- `alertTo`: the Discord channel id the alerts go to; absent means no alerts.

## The hardware line

Under each card's name: model · CPU and cores · memory · disk · OS, for example `Apple MacBookPro16,1 · i9-9880H 8코어 16스레드 · 32GB · 디스크 530GB · Fedora 44`. It is read with everything else on every run, from the same command (a few small files and sysctls, nothing worth caching), and kept in `machines.json` as `spec`; while a computer is unseen its card keeps the last one read.

| | linux | mac |
| --- | --- | --- |
| model | `/sys/class/dmi/id/sys_vendor` (first word) + `product_name` | `sysctl -n hw.model` |
| CPU | first `model name` of `/proc/cpuinfo`, shortened (`Intel(R) Core(TM) i9-9880H CPU @ 2.30GHz` → `i9-9880H`) | `sysctl -n machdep.cpu.brand_string` |
| cores, threads | `cpu cores` of `/proc/cpuinfo`, `nproc` | `sysctl -n hw.physicalcpu hw.logicalcpu` |
| memory | `MemTotal`, rounded up to whole GB (the kernel keeps a little) | `sysctl -n hw.memsize` |
| disk | size of `/` from `df -P` | size of the data volume from `df -P` |
| OS | `PRETTY_NAME` of `/etc/os-release`, without `Linux` and the edition | `macOS` + `sw_vers -productVersion` |

Cores are physical and threads logical: `8코어 16스레드` when they differ, `4코어` once when they are the same (or only one is known).

`dori machines collect` prints the same line as `spec="…"` on each `MACHINE` line.

Each read is one command (`sh -c '<script>'` over `ssh -o BatchMode=yes -o ConnectTimeout=6`) under `timeout 22`, all computers at once, so a run ends in about 25 seconds even when one is off. The scripts only read; they print no environment variable or secret.

## Alerts

Sent with `DORI_HOME/bin/dori-reply <alertTo> <text>`, once per change; what was told is kept in `DORI_HOME/state/machines-alerts.json`. A failed send is not recorded, so the next run tries again.

| when | message |
| --- | --- |
| a laptop's charger loses power (online 1 → 0) | `⚠️ <name> 충전기 전기 끊김, 배터리 N%, 남은 시간 …` |
| unseen 3 runs in a row (3 minutes) | `⚠️ <name> 안 보여요(전원·네트워크 확인)` |
| seen again after that | `✅ <name> 다시 켜짐` |
| the charger has power again | `✅ <name> 충전 중(충전기 다시 연결), 배터리 N%` |
| on battery and under 20% | `⚠️ <name> 배터리 N% (20% 아래, 충전기 없음)` (once until it charges or rises) |

The first reading of a charger only records it: a collector started while a laptop runs on battery does not alert.

To try it without messaging the real channel, point the run at another channel:

```bash
DORI_MACHINES_ALERT_TO=1469145292145164571 dori machines collect
```

## Running it from a systemd user timer

These units are an example; the lead installs them. Adjust the checkout path and `DORI_HOME`.

`~/.config/systemd/user/dori-machines.service`:

```ini
[Unit]
Description=dori machines: read each computer for the board's 머신 tab and send power alerts

[Service]
Type=oneshot
TimeoutStartSec=60
Environment=DORI_HOME=%h/.dori
Environment=PATH=%h/.local/bin:%h/.bun/bin:/usr/local/bin:/usr/bin
ExecStart=%h/.bun/bin/bun %h/workspace/dori-superagent/src/cli.ts machines collect
```

`~/.config/systemd/user/dori-machines.timer`:

```ini
[Unit]
Description=Run dori machines collect every minute

[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
AccuracySec=5s

[Install]
WantedBy=timers.target
```

Install and check:

```bash
systemctl --user daemon-reload
systemctl --user enable --now dori-machines.timer
systemctl --user list-timers dori-machines.timer
journalctl --user -u dori-machines.service -n 20 --no-pager
```

The board reads `machines.json` on each page load of the tab and says so when the last collection is more than 5 minutes old (the timer stopped).
