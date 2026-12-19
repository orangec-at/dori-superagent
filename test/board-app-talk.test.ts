import { expect, test } from "bun:test";
import { readAsk } from "../src/asks.ts";
import { Refusal } from "../src/refusal.ts";
import { post, start, tailnet, tokenOf } from "./board-setup.ts";

const json = async (url: string): Promise<Record<string, string>> =>
  (await (await fetch(url, { headers: tailnet() })).json()) as Record<string, string>;

test("/api/v1/asks, /work and /thread/<c> answer a writer the old tabs' HTML, the open ask's buttons bound to the writer", async () => {
  const b = start();
  const csrf = await tokenOf(b.url);
  for (const path of ["/api/v1/asks", "/api/v1/work", "/api/v1/thread/lead"])
    expect((await fetch(`${b.url}${path}`, { headers: tailnet({ "tailscale-user-login": "" }) })).status).toBe(403);
  const asks = await json(`${b.url}/api/v1/asks`);
  expect(Object.keys(asks)).toEqual(["list"]);
  expect(asks["list"]).toContain('action="/decide"');
  expect(asks["list"]).toContain(`name="csrf" value="${csrf}"`);
  const page = await (await fetch(`${b.url}/?tab=asks`, { headers: tailnet() })).text();
  expect(page).toContain(asks["list"]!);
  expect((await json(`${b.url}/api/v1/work`))["list"]).toContain('href="/?c=lead"');
  const lead = await json(`${b.url}/api/v1/thread/lead`);
  expect(Object.keys(lead).sort()).toEqual(["composer", "pane", "title"]);
  expect(lead["composer"]).toContain('action="/request"');
  expect(lead["composer"]).toContain('name="c" value="lead"');
  expect((await fetch(`${b.url}/api/v1/thread/lane%3Anope`, { headers: tailnet() })).status).toBe(404);
  expect((await fetch(`${b.url}/api/v1/thread/%E0%A4%A`, { headers: tailnet() })).status).toBe(404);
});

test("POST /api/v1/decide answers {result} with the card; a repeat is not sent twice; /decide still answers 303", async () => {
  const b = start();
  const form = { csrf: await tokenOf(b.url), id: "vg-analytics", choice: "A", tidy: "1" };
  const ok = (await (await post(b.url, "/api/v1/decide", form, tailnet())).json()) as Record<string, unknown>;
  expect([ok["result"], ok["held"], ok["bad"]]).toEqual(["sent", false, false]);
  expect(ok["card"]).toContain("보냄: A");
  expect(readAsk(b.home, "vg-analytics")?.sent?.choice).toBe("A");
  expect(((await (await post(b.url, "/api/v1/decide", form, tailnet())).json()) as { result: string }).result).toBe(
    "sent",
  );
  expect(b.sent).toHaveLength(1);
  expect((await post(b.url, "/api/v1/decide", { ...form, choice: "Z" }, tailnet())).status).toBe(409);
  expect((await post(b.url, "/api/v1/decide", { ...form, csrf: "0".repeat(64) }, tailnet())).status).toBe(403);
  expect((await post(b.url, "/decide", { ...form, choice: "B" }, tailnet())).status).toBe(303);
  const req = await post(b.url, "/api/v1/request", { csrf: form.csrf, text: "앱에서" }, tailnet());
  expect(((await req.json()) as { result: string }).result).toBe("sent");
  expect(b.sent.at(-1)).toBe("[reply=board from=재일-board] 앱에서");
});

test("POST /api/v1/request says queued, held and failed; held and failed leave the ask unmarked", async () => {
  const answers = { QUEUED: "queued", HELD: "held" } as const;
  for (const [said, result] of Object.entries(answers)) {
    const b = start({ toLead: async () => said });
    const csrf = await tokenOf(b.url);
    const r = (await (await post(b.url, "/api/v1/request", { csrf, text: "앱에서" }, tailnet())).json()) as {
      result: string;
      held: boolean;
    };
    expect([r.result, r.held]).toEqual([result, result === "held"]);
    const d = (await (
      await post(b.url, "/api/v1/decide", { csrf, id: "vg-analytics", choice: "A" }, tailnet())
    ).json()) as {
      result: string;
      card?: string | null;
    };
    expect(d.result).toBe(result);
    expect(readAsk(b.home, "vg-analytics")?.sent === undefined).toBe(result === "held");
  }
  const down = start({
    toLead: async () => {
      throw new Refusal("no lead pane registered");
    },
  });
  const csrf = await tokenOf(down.url);
  const f = (await (await post(down.url, "/api/v1/request", { csrf, text: "앱에서" }, tailnet())).json()) as {
    result: string;
    bad: boolean;
  };
  expect([f.result, f.bad]).toEqual(["failed", true]);
  expect((await post(down.url, "/api/v1/request", { csrf, text: " " }, tailnet())).status).toBe(400);
});
