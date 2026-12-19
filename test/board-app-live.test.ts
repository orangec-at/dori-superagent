import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Agent } from "../src/agents.ts";
import { readAsk } from "../src/asks.ts";
import type { GatewaySeen } from "../src/board-gateway.ts";
import { appHref } from "../web/app/nav.ts";
import { NOW, post, start, tailnet, tokenOf } from "./board-setup.ts";

const seen = (at: number): GatewaySeen => ({ at, platform: "slack", active: null, activePlatform: null });

/** A board with one bot (dido); `gateway` says whether the gateway reader saw it answer on Slack. */
function board(gateway: boolean) {
  const b = start(
    gateway ? { office: { gateway: (a: Agent) => (a.name === "dido" ? seen(NOW - 180_000) : null) } } : {},
  );
  writeFileSync(
    join(b.home, "agents.json"),
    JSON.stringify([{ name: "dido", host: "", profile: "dido", role: "design", description: "디도(fedora): 디자인" }]),
  );
  return b;
}

const json = async (url: string): Promise<Record<string, string>> =>
  (await (await fetch(url, { headers: tailnet() })).json()) as Record<string, string>;

test("/api/v1/live and /office answer a writer the old tabs' HTML, with and without the gateway reader", async () => {
  for (const gateway of [true, false]) {
    const b = board(gateway);
    for (const t of ["live", "office"])
      expect((await fetch(`${b.url}/api/v1/${t}`, { headers: tailnet({ "tailscale-user-login": "" }) })).status).toBe(
        403,
      );
    const live = await json(`${b.url}/api/v1/live`);
    expect(live["list"]).toContain('data-bot="dido"');
    expect(live["list"]!.includes("Slack에서 답함")).toBe(gateway);
    expect(await (await fetch(`${b.url}/?tab=live`, { headers: tailnet() })).text()).toContain(live["list"]!);
    const office = await json(`${b.url}/api/v1/office`);
    expect(office["pane"]!.includes("Slack에서 답함")).toBe(gateway);
    expect(office["side"]).toBe("");
    expect(office["csrf"]).toBe(await tokenOf(b.url));
    const page = await (await fetch(`${b.url}/?tab=office`, { headers: tailnet() })).text();
    expect(page).toContain(office["pane"]!);
    expect(page).toContain(office["list"]!);
  }
});

test("reading 사무실 never marks an ask opened; POST /api/v1/office/opened does; `/` still does on GET", async () => {
  const b = board(false);
  const opened = () => readAsk(b.home, "vg-analytics")?.openedAt;
  const office = await json(`${b.url}/api/v1/office?d=vg-analytics`);
  expect(office["side"]).toContain("분석 도구는?");
  expect(office["pane"]).toContain('data-ask="vg-analytics"');
  await fetch(`${b.url}/api/v1/office?d=vg-analytics`, { method: "HEAD", headers: tailnet() });
  await fetch(`${b.url}/api/version?scope=office`, { headers: tailnet() });
  expect(opened()).toBeUndefined();
  const csrf = await tokenOf(b.url);
  const bad = await post(
    b.url,
    "/api/v1/office/opened",
    { csrf: "0".repeat(csrf.length), id: "vg-analytics" },
    tailnet(),
  );
  expect(bad.status).toBe(403);
  expect(opened()).toBeUndefined();
  const res = await post(b.url, "/api/v1/office/opened", { csrf, id: "vg-analytics" }, tailnet());
  expect(await res.json()).toEqual({ result: "sent" });
  expect(opened()).toBe(NOW);
  expect((await json(`${b.url}/api/v1/office`))["pane"]).toContain('data-stage="seen"><h4>보는 중 · 1');

  const old = board(false);
  await fetch(`${old.url}/?tab=office&d=vg-analytics`, { headers: tailnet() });
  expect(readAsk(old.home, "vg-analytics")?.openedAt).toBe(NOW);
});

test("appHref sends the old 지금 and 사무실 links here, keeping by and d", () => {
  expect(appHref("/?tab=live")).toBe("/app/now/live");
  expect(appHref("/?tab=office&by=machine&d=vg-analytics")).toBe("/app/now/office?by=machine&d=vg-analytics");
  expect(appHref("/?tab=office&c=dido")).toBe("/app/now/work?c=dido");
});
