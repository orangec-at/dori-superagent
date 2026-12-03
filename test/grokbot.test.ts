import { expect, test } from "bun:test";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { agentLine, delegate, loadAgents } from "../src/agents.ts";
import { autopilotTick } from "../src/autopilot.ts";
import { COUPAS, setup as autopilotSetup } from "./autopilot-setup.ts";
import { AUTOPILOT_ENV, pinEnv } from "./env-pin.ts";
import { answering, GROK, HOST, KEY, machine, NOW, type Seen, setHook } from "./grokbot-setup.ts";

pinEnv(AUTOPILOT_ENV);

const opts = (home: string, timeoutMs = 10_000) => ({ home, timeoutMs, now: () => NOW });

test("agents.json: a grokbot needs no profile and gets default paths; a bad path is refused; hermes is unchanged", () => {
  const { home } = machine([GROK, { name: "endo", host: "", profile: "endo", role: "", description: "" }]);
  const [grok, endo] = loadAgents(home);
  expect(grok?.grok).toEqual({ env: "~/.dori-grok/grok-main.env", outbox: "~/.dori-grok/outbox" });
  expect(endo).toEqual({ name: "endo", host: "", profile: "endo", role: "", description: "" });
  expect(agentLine(grok!)).toBe(`grok-main ${HOST} grokbot research - Grok`);
  expect(() => loadAgents(machine([{ ...GROK, grok: { env: "~/../x.env" } }]).home)).toThrow("grok.env must be");
  expect(() => loadAgents(machine([{ ...GROK, kind: "gpt" }]).home)).toThrow("kind must be");
  expect(() => loadAgents(machine([{ ...GROK, kind: "hermes" }]).home)).toThrow("profile must match");
});

test("200: the task goes to the webhook with the key, the answer is printed and moved to outbox/done", async () => {
  const m = machine();
  const seen: Seen[] = [];
  setHook(answering(m.mac, "grok says hi\n", seen));
  const text = "summarize it's $HOME `id`; done";
  expect(await delegate(m.exec, "grok-main", text, opts(m.home))).toEqual({
    outcome: "ok",
    code: 0,
    output: "grok says hi\n",
  });
  expect(seen).toHaveLength(1);
  const { auth, id, task, reply_path } = seen[0]!;
  expect([auth, task]).toEqual([`Bearer ${KEY}`, text]);
  expect(id).toMatch(/^d-20261201080000-[0-9a-f]{6}$/);
  expect(reply_path).toBe(`~/.dori-grok/outbox/${id}.md`);
  expect(readFileSync(join(m.mac, ".dori-grok/outbox/done", `${id}.md`), "utf8")).toBe("grok says hi\n");
  expect(existsSync(join(m.mac, ".dori-grok/outbox", `${id}.md`))).toBe(false);
  // The key never leaves the Mac mini: no argv this machine ran holds it.
  expect(m.calls.flat().some((a) => a.includes(KEY))).toBe(false);
  expect(JSON.parse(readFileSync(join(m.home, "delegations.jsonl"), "utf8"))).toMatchObject({
    agent: "grok-main",
    outcome: "ok",
    code: 0,
  });
});

test("a non-200 webhook fails at once with the status alone; a missing key file names the file", async () => {
  const m = machine();
  setHook(() => new Response(`denied for ${KEY}`, { status: 401 }));
  const r = await delegate(m.exec, "grok-main", "x", opts(m.home));
  expect(r).toEqual({ outcome: "failed", code: 1, output: "webhook HTTP 401", kind: "fatal" });
  expect(m.calls).toHaveLength(1);
  const none = machine([{ ...GROK, grok: { env: "~/.dori-grok/none.env" } }]);
  const r2 = await delegate(none.exec, "grok-main", "x", opts(none.home));
  expect(r2).toEqual({ outcome: "failed", code: 1, output: "no key file ~/.dori-grok/none.env", kind: "fatal" });
});

test("the answer is read only once its size is the same on two looks in a row", async () => {
  const m = machine();
  const seen: Seen[] = [];
  setHook(answering(m.mac, "part1", seen));
  let looks = 0;
  // The bot is still writing at the first look: it appends right after that size was read.
  m.after.f = (script) => {
    if (script.includes("wc -c") && ++looks === 1) appendFileSync(seen[0]!.file, "part2");
  };
  const r = await delegate(m.exec, "grok-main", "x", opts(m.home));
  expect(r.output).toBe("part1part2");
  expect(looks).toBe(3);
});

test("no answer file within the timeout ends as a timeout, and the request stays answerable later", async () => {
  const m = machine();
  const r = await delegate(m.exec, "grok-main", "x", opts(m.home, 50));
  expect(r).toEqual({ outcome: "timeout", code: null, output: "no answer within 0.05s", kind: "transient" });
  expect(m.calls.length).toBeGreaterThan(1);
});

test("the autopilot never hands work to a Grok Bot, even one a roadmap names as owner", async () => {
  const { d, home, launched, launch } = autopilotSetup({ coupas: COUPAS });
  const hermes = (name: string) => ({ name, host: "", profile: name, role: "", description: "" });
  writeFileSync(join(home, "agents.json"), JSON.stringify([{ ...GROK, name: "hongbungi" }, hermes("bido")]));
  await autopilotTick(d, launch);
  expect(launched.map((l) => l.bot)).toEqual(["bido"]);
});
