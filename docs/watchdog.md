# Watching the watchers

The duty loop (`dori duty`, every minute) and the hourly loop (`dori loop`) are what notice a stuck lane. Nothing noticed when one of them stopped: a crashed pane, a session restarted without its loops, a pass that hangs. The watchdog is a second, independent check that runs outside every agent session.

## Heartbeats

After every pass, each loop writes `$DORI_HOME/state/heartbeat/<name>.json`:

```json
{"at":"2026-12-03T05:20:00.000Z","pid":607735}
```

`duty` is the duty loop and `loop` the hourly loop. A pass that was skipped (a stop file, a run less than an hour after the last) or that failed still writes it: the loop went round. A loop started from code older than this file writes none until it is restarted (`dori self-update` restarts both).

## `dori watchdog`

One run reads the heartbeats and compares their age with a limit per loop, in minutes:

```json
"watchdog": { "limits": { "duty": 5, "loop": 120 } }
```

in `config.json` (these are the defaults; `false` stops watching one, and another name, say a heartbeat some other loop writes, is watched too).

- A loop past its limit, or with no heartbeat at all, is told to the lead in one `[WATCHDOG]` message naming the loop, its pane, the last heartbeat, how old it is and whether its pid still lives.
- The same stall is told once. `state/watchdog.json` keeps the heartbeat each told stall stopped at; when the loop beats again it is forgotten, so its next stall is told again.
- While the duty loop is stalled nobody flushes the lead's inbox, so each watchdog run does. A `[WATCHDOG]` message queued for a busy lead still arrives once the lead is idle.
- With no lead registered nothing counts as told, and the next run tries again.

It prints one line per loop (`WATCHDOG_OK`, `WATCHDOG_ALERT`, `WATCHDOG_TOLD`) and exits 0. It never restarts anything: what to do about a stopped loop is the lead's call.

## Running it from a systemd user timer

The watchdog must not live in a session it is watching, so a systemd user timer runs it. These units are an example; the lead installs them. Adjust the paths to the checkout and `DORI_HOME`, and make sure `PATH` reaches `herdr` (or `hc`), which delivers the message.

`~/.config/systemd/user/dori-watchdog.service`:

```ini
[Unit]
Description=dori watchdog: tell the lead when the duty or hourly loop stopped

[Service]
Type=oneshot
Environment=DORI_HOME=%h/.dori
Environment=PATH=%h/.local/bin:%h/.bun/bin:/usr/local/bin:/usr/bin
ExecStart=%h/.bun/bin/bun %h/workspace/dori-superagent/src/cli.ts watchdog
```

`~/.config/systemd/user/dori-watchdog.timer`:

```ini
[Unit]
Description=Run the dori watchdog every 2 minutes

[Timer]
OnBootSec=3min
OnUnitActiveSec=2min
Persistent=true

[Install]
WantedBy=timers.target
```

Install and check:

```sh
systemctl --user daemon-reload
systemctl --user enable --now dori-watchdog.timer
systemctl --user list-timers dori-watchdog.timer
journalctl --user -u dori-watchdog.service -n 20
```

A timer that runs while you are logged out needs `loginctl enable-linger $USER`. List the timer under the watches of the lead's handoff (see [handoff.md](handoff.md)), so a new lead checks it is alive.
