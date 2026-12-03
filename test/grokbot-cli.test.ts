import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { main } from "../src/cli.ts";
import { answering, GROK, HOST, KEY, machine, type Seen, setHook } from "./grokbot-setup.ts";
import { setup } from "./harness-setup.ts";

/** Runs dori with the fake Mac mini as the Grok Bot's host; returns its exit code and every line it printed. */
async function dori(argv: string[], agents: unknown[] = [GROK], before?: (mac: string) => void) {
  const { d } = setup();
  const m = machine(agents);
  writeFileSync(join(d.store.root, "agents.json"), JSON.stringify(agents));
  before?.(m.mac);
  const out: string[] = [];
  const [l, e, w] = [console.log, console.error, process.stdout.write];
  console.log = console.error = (...a: unknown[]) => void out.push(a.join(" "));
  process.stdout.write = ((s: string) => out.push(s) > 0) as typeof process.stdout.write;
  try {
    return { code: await main(argv, { ...d, exec: m.exec }), out, m };
  } finally {
    [console.log, console.error, process.stdout.write] = [l, e, w];
  }
}

test("dori delegate to a Grok Bot exits 0 with the answer, 1 on a non-200, 124 on a timeout", async () => {
  let mac = "";
  const ok = await dori(["delegate", "grok-main", "--text", "hi"], [GROK], (m) => {
    mac = m;
    setHook(answering(m, "answer\n"));
  });
  expect([ok.code, ok.out, mac !== ""]).toEqual([0, ["answer\n"], true]);
  setHook(() => new Response("", { status: 401 }));
  const bad = await dori(["delegate", "grok-main", "--text", "hi"]);
  expect([bad.code, bad.out]).toEqual([1, ["DELEGATE_FAILED grok-main: webhook HTTP 401", "DELEGATE_KIND fatal"]]);
  setHook(() => new Response("", { status: 200 }));
  const late = await dori(["delegate", "grok-main", "--text", "hi", "--timeout", "0.05"]);
  expect([late.code, late.out]).toEqual([124, ["DELEGATE_TIMEOUT grok-main: no answer within 0.05s"]]);
  const listed = await dori(["agents"]);
  expect(listed.out).toEqual([`grok-main ${HOST} grokbot research - Grok`]);
});

test("dori grok create asks the primary bot and prints the agents.json entry once the new key file exists", async () => {
  const seen: Seen[] = [];
  const made = await dori(["grok", "create", "grok-news", "--job", "아침 뉴스 요약"], [GROK], (mac) =>
    setHook(async (req) => {
      const r = await answering(mac, "made grok-news\n", seen)(req);
      writeFileSync(join(mac, ".dori-grok", "grok-news.env"), `GROK_WEBHOOK_URL=x\nGROK_WEBHOOK_KEY=${KEY}\n`);
      return r;
    }),
  );
  expect(made.code).toBe(0);
  expect(seen[0]?.task).toContain("이름 grok-news");
  expect(seen[0]?.task).toContain("~/.dori-grok/grok-news.env");
  expect(made.out[0]).toBe("made grok-news\n");
  expect(JSON.parse(made.out[1]!.replace(/^AGENT_ENTRY /, ""))).toEqual({
    name: "grok-news",
    kind: "grokbot",
    host: HOST,
    profile: "",
    role: "",
    description: "아침 뉴스 요약",
    grok: { env: "~/.dori-grok/grok-news.env", outbox: "~/.dori-grok/outbox" },
  });
  expect(made.out.join("\n")).not.toContain(KEY);

  const pending = await dori(["grok", "create", "grok-news", "--job", "x"], [GROK], (mac) =>
    setHook(answering(mac, "working on it\n")),
  );
  expect(pending.code).toBe(1);
  expect(pending.out.at(-1)).toBe(`GROK_ENV_MISSING grok-news: ~/.dori-grok/grok-news.env not on ${HOST} yet`);
});

test("dori grok create refuses a taken name and a harness with no Grok Bot", async () => {
  await expect(dori(["grok", "create", "grok-main", "--job", "x"])).rejects.toThrow("already in");
  const hermes = [{ name: "endo", host: "", profile: "endo", role: "", description: "" }];
  await expect(dori(["grok", "create", "grok-news", "--job", "x"], hermes)).rejects.toThrow("no Grok Bot");
});
