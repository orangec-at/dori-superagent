# Grok Bots

`dori delegate <name>` can hand work to a [Grok Bot](https://docs.x.ai/grok-bot) (xAI, X Premium) the same way it hands work to a hermes bot. dori uses only the official route: the bot's routine has a webhook trigger (in), and the bot writes its answer to a file on a computer it is connected to (out). The unofficial `gbot` CLI is not used.

## 1. Make the routine

In the Grok Bot app, connect the Mac mini as **Your computer**, then give the bot a routine with a **webhook trigger** ([docs](https://docs.x.ai/grok-bot/skills-routines-and-automations#webhooks)). The routine's instruction:

> The webhook body is JSON `{ "id", "task", "reply_path" }`. Do `task`. When you are done, write your whole answer as markdown to `reply_path` on my computer (`~` is my home folder). Write the file in one go. Drafts only for anything that posts, sends, buys or deletes.

Each bot has its own routine, URL and key. A bot made with `dori grok create` gets one too (see below).

## 2. Put the key on the Mac mini

Copy the webhook URL and key into `~/.dori-grok/<name>.env` on the Mac mini (`chmod 600`):

```
GROK_WEBHOOK_URL=https://...
GROK_WEBHOOK_KEY=...
```

The first bot's file may be called `~/.dori-grok/webhook.env`. Point `grok.env` at it. The key never leaves the Mac mini. Every step runs there over `ssh <host>`: curl reads the key from the file and gets it on stdin, and only the HTTP status comes back.

## 3. List the bot in agents.json

```json
{ "name": "grok-main", "kind": "grokbot", "host": "mac@mac-macmini", "profile": "", "role": "research",
  "description": "Grok Bot (xAI)", "grok": { "env": "~/.dori-grok/webhook.env", "outbox": "~/.dori-grok/outbox" } }
```

`grok.env` defaults to `~/.dori-grok/<name>.env` and `grok.outbox` defaults to `~/.dori-grok/outbox`. `dori agents` lists the bot with `grokbot` in place of the profile.

## 4. First test

```
dori delegate grok-main --text '한 줄로 자기소개 해줘' --timeout 300
```

dori POSTs `{id, task, reply_path: "~/.dori-grok/outbox/<id>.md"}` (`id` is `d-<UTC time>-<6 hex>`). Anything but HTTP 200 exits 1 right away with `DELEGATE_FAILED <name>: webhook HTTP <status>`. After a 200, dori checks the answer file every 5 seconds (`DORI_GROK_POLL_MS`). Once the file has the same size on two checks in a row, dori prints it and moves it to `outbox/done/`. No file within `--timeout` (default 600s) exits 124 with `DELEGATE_TIMEOUT`. Every run is logged to `delegations.jsonl`, the same as a hermes bot's.

## Making another bot

```
dori grok create grok-news --job '아침마다 AI 뉴스 5개 요약'
```

The first Grok Bot in agents.json is asked, through its webhook, to make the new bot. The new bot works within the same approval limits and gets its own webhook routine, whose key it writes to `~/.dori-grok/grok-news.env` on the Mac mini. When the answer comes and that file exists, the command prints `AGENT_ENTRY {...}`, the line to add to agents.json. dori never edits agents.json itself. Before that file exists, the command exits 1 with `GROK_ENV_MISSING`.

## Limits

The autopilot never hands work to a Grok Bot, even when a roadmap names one as owner or `@bot`. Its runs come out of the weekly Grok usage pool, so only a person or the lead calls it. The board's 연결 tab shows a Grok Bot as `Grok Bot` / `xai` without reading anything on its machine. `dori agents avatars` skips Grok Bots; give one a picture with agents.json `avatar`.
