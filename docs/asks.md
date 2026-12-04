# Asks: binding an approval to what was approved

When an ask approves an action (posting, merging, sending), store what it approves, so whoever acts on the answer can check that the thing is still the one approved.

```sh
# a file: its absolute path and the first 12 hex characters of its sha256 are stored
dori ask post-video --question "이 판으로 올릴까요?" --option A=올려 --option B=보류 \
  --target "모자걸이 영상 v3" --target-file ~/.dori/out/hat-hook-v3.mp4

# a PR: the label alone, naming the head that was reviewed
dori ask merge-112 --question "병합할까요?" --option A=병합 --option B=보류 \
  --target "orangec-at/dori-superagent#112 head 1a2b3c4"
```

`--target-file` without `--target` uses the path as the label. The ask file gets `target: {label, path?, sha256?}`. Asks without a target are unchanged.

The board's 확인 필요 card shows `대상: <label> · <first 8 of the sha>`.

Before acting on the answer:

```sh
dori ask check post-video
```

| Output | Exit |
| --- | --- |
| `TARGET_SAME <sha> answer=<A>` | 0 |
| `TARGET_CHANGED <old sha> <new sha>` | 2 |
| `TARGET_MISSING <path>` | 3 |
| `TARGET_CONSUMED <time>` | 4 |
| `ASK_UNANSWERED` | 5 |

The checks run in that order of importance: an approval already used is `TARGET_CONSUMED`, an ask with no answer yet is `ASK_UNANSWERED`, and only then is the file compared. An ask with no `--target-file`, or a file that cannot be read (a directory, no permission), is refused (exit 1). Act only on `TARGET_SAME`, and only when its `answer=` is the option that approves; otherwise ask again.

Once the approval has been used, `dori ask close <id> --consumed` closes the ask (as plain `close` does) and records `consumedAt`; from then on `ask check` answers `TARGET_CONSUMED`, so the same approval is not used twice. It works on an already closed ask too, and keeps the first time.
