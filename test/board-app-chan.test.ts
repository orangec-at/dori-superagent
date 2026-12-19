import { expect, test } from "bun:test";
import type { ChannelCopy } from "../src/channel-source.ts";
import { post, start, tailnet, tokenOf } from "./board-setup.ts";

/** A Discord copy with #dori and #fmv; every send is recorded and answered with `result`. */
function fakeCopy(result: "sent" | "failed" = "sent") {
  const sends: [string, string][] = [];
  const at = Date.UTC(2026, 10, 13, 0, 40);
  const discord: ChannelCopy = {
    view: () => ({
      syncedAt: at,
      error: null,
      skipped: [],
      channels: [
        { key: "dori", name: "dori", kind: "channel", messages: [] },
        {
          key: "fmv",
          name: "fmv",
          kind: "channel",
          messages: [{ at, author: "도리도라", mine: false, bot: true, text: "vg-umami 올렸어요" }],
        },
      ],
    }),
    stamp: () => sends.length,
    send: async (key, text) => {
      sends.push([key, text]);
      return result;
    },
  };
  return { discord, sends };
}

test("/api/v1/chan answers a writer the 채널 tab's list and open channel, with a composer bound to the writer", async () => {
  const { discord } = fakeCopy();
  const b = start({ discord });
  expect((await fetch(`${b.url}/api/v1/chan?d=fmv`, { headers: tailnet({ "tailscale-user-login": "" }) })).status).toBe(
    403,
  );
  const res = await fetch(`${b.url}/api/v1/chan?d=fmv`, { headers: tailnet() });
  expect(res.headers.get("cache-control")).toBe("no-store");
  const got = (await res.json()) as Record<string, string>;
  expect(Object.keys(got).sort()).toEqual(["list", "pane"]);
  expect(got["list"]).toContain(">#dori<");
  expect(got["pane"]).toContain("vg-umami 올렸어요");
  expect(got["pane"]).toContain(`name="csrf" value="${await tokenOf(b.url)}"`);
  const none = (await (await fetch(`${b.url}/api/v1/chan?d=nope`, { headers: tailnet() })).json()) as Record<
    string,
    string
  >;
  expect(none["pane"]).toBe("");
});

test("POST /api/v1/chan sends through the same checks as /chan and answers {result}; /chan still answers 303", async () => {
  const { discord, sends } = fakeCopy();
  const b = start({ discord });
  const form = { csrf: await tokenOf(b.url), d: "dori", text: "앱에서" };
  const ok = await post(b.url, "/api/v1/chan", form, tailnet());
  expect(ok.status).toBe(200);
  expect(await ok.json()).toEqual({ result: "sent" });
  expect(sends).toEqual([["dori", "앱에서"]]);
  expect((await post(b.url, "/api/v1/chan", { ...form, csrf: "0".repeat(64) }, tailnet())).status).toBe(403);
  expect((await post(b.url, "/api/v1/chan", { ...form, d: "secret" }, tailnet())).status).toBe(404);
  expect(sends).toHaveLength(1);
  expect((await post(b.url, "/chan", form, tailnet())).status).toBe(303);
  const bad = fakeCopy("failed");
  const b2 = start({ discord: bad.discord });
  const res = await post(b2.url, "/api/v1/chan", { ...form, csrf: await tokenOf(b2.url) }, tailnet());
  expect(await res.json()).toEqual({ result: "failed" });
});
