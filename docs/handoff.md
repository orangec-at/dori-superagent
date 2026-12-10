# The handoff form

A lead that rotates (`[LEAD ROTATE]`, see the README) and a lane that ends both leave a handoff in the same form. The next reader arrives with no memory of the shift before, so the handoff has to say what is going on, what must still be running, and what to do next.

`dori handoff form` prints it. Six sections, as `## ` headings in this order:

1. 진행 중인 일: each piece of work in progress, its state, and what whoever takes over does with it.
2. 끝난 일: what was finished, each with its evidence (PR, commit, file).
3. 열린 질문: questions still waiting, who answers and where the answer arrives. For a lead also the reply addresses (`[reply=...]` envelopes, promised answers) and the decisions waiting.
4. 살아 있어야 할 감시: everything that must keep running (a pid, a systemd timer or service, a dori timer, an address that must answer 200), each with the command that checks it.
5. 다음 할 일: the next three things.
6. 이상했던 점: anything that was not as usual. "없음" when there was nothing.

At the end, one ```` ```json ```` block holds the parts a command reads:

```json
{
  "watches": [
    { "name": "duty 반복", "kind": "pid", "pid": 607735, "check": "ps -p 607735" },
    { "name": "dori-watchdog", "kind": "unit", "unit": "dori-watchdog.timer", "check": "systemctl --user is-active dori-watchdog.timer" },
    { "name": "PR 리뷰 독촉", "kind": "dori-timer", "id": "pr-nudge", "check": "dori timer list" },
    { "name": "키 입력 페이지", "kind": "http", "url": "http://127.0.0.1:4019/", "check": "curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4019/" }
  ],
  "next": ["...", "...", "..."]
}
```

`kind` is `pid` (with `pid`), `unit` (a systemd user unit, with `unit`), `dori-timer` (with `id`) or `http` (with `url`, an `http://` or `https://` address with no user or password in it). Use `http` for what a session serves from its own shell, whose pid changes with every session: watch the address, not the process. `watches` is `[]` when nothing must stay alive. `next` lists 1 to 3 things. The json sits in the same file as the prose, so a handoff is still one path.

## Commands

- `dori handoff check FILE` prints `HANDOFF_BAD <problem>` for each way the file breaks the form, then `ALIVE` or `DEAD` per watch (a pid is signalled with 0, a unit asked with `systemctl --user is-active`, a dori timer looked up in `timers.json`, an address fetched once with a 5 second limit and ALIVE only on 200: a redirect, any other status, a refused connection or no answer in time is DEAD), then the next things, and `HANDOFF_OK` when the form holds. It exits 1 on a problem or a dead watch.
- `dori handoff save <key> [--file F]` stores a lane's handoff (F, or stdin, which works over ssh for a lane on another machine) at `$DORI_HOME/handoff/lanes/<key>.md`, and refuses one that breaks the form.

## Where it is used

- The `[LEAD ROTATE]` request asks the lead to write `$DORI_HOME/handoff/<time>.md` in this form and to run `dori handoff check` on it before it stops. The operations document (`lead/operations.md`) stays as it was: what holds every day.
- The `[LEAD ROTATED]` first message tells the new lead to run `dori handoff check` on that file first, restart or report what is `DEAD`, and only then read on and take up work.
- The lane rules (`prompts/lane-footer.md`, `lane-footer-remote.md`) have a lane save its handoff with `dori handoff save` before it sends READY.
