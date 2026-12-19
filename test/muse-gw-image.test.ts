import { beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GW, lastAudit, museHome, run, stub, withMuseHome } from "./muse-gw-harness";

withMuseHome();

// coupas-image-attach (a Python script, run through muse-gw's redirect guard) and dori are stubs that record their
// arguments, so nothing touches the network.
describe("muse-gw image and coupas need-images", () => {
  const coupas = () => join(museHome(), ".dori", "coupas-copy");
  const attach = (body: string) => {
    const path = join(museHome(), ".dori", "bin", "coupas-image-attach");
    writeFileSync(path, `#!/usr/bin/env python3\nimport sys, urllib.request\n${body}\n`);
    chmodSync(path, 0o755);
  };
  const attachOk =
    () => `open(${JSON.stringify(join(museHome(), "attach.args"))}, "w").write("\\n".join(sys.argv[1:]) + "\\n")
print("downloading")
print(f"ATTACHED {sys.argv[1]} /img/{sys.argv[1]}.png 10 bytes image/png")`;
  /** Makes the stub follow one redirect to `target` through whatever opener urlopen would use. */
  const redirectTo = (target: string) =>
    `h = next(x for x in urllib.request._opener.handlers if isinstance(x, urllib.request.HTTPRedirectHandler))
h.redirect_request(urllib.request.Request(sys.argv[2]), None, 302, "Found", {}, ${JSON.stringify(target)})
${attachOk()}`;
  const attachLog = () => join(museHome(), "attach.args");
  const doriLog = () => join(museHome(), "dori.args");
  const readLog = (path: string) => {
    try {
      return readFileSync(path, "utf8");
    } catch {
      return "";
    }
  };
  const post = (id: string, date: string, extra: Record<string, string> = {}) => ({
    id,
    date,
    time: "12:30",
    body: `${id} first line of the body that runs well past forty characters\nsecond line`,
    reply: `REPLY-${id} https://link.coupang.com/a/x`,
    video: "",
    aiLabel: false,
    ...extra,
  });

  beforeEach(() => {
    mkdirSync(coupas(), { recursive: true });
    writeFileSync(
      join(coupas(), "posts.json"),
      JSON.stringify({
        posts: [
          post("later-post", "2026-12-02"),
          post("video-post", "2026-11-29", { video: "/x/v.mp4" }),
          post("has-image", "2026-11-29", { image: "/x/i.png" }),
          post("posted-post", "2026-11-28"),
          post("early-post", "2026-11-30"),
        ],
      }),
    );
    writeFileSync(join(coupas(), "posted.json"), JSON.stringify({ "posted-post": { postedAt: "x", url: "y" } }));
    attach(`${attachOk()}\nprint("warning: slow", file=sys.stderr)`);
    stub(join(museHome(), ".local", "bin", "dori"), `printf '%s\\n' "$@" > "${doriLog()}"\necho "SENT m1"`);
  });

  test("attaches from muse.ai and fbcdn hosts, returns the ATTACHED line and tells the lead", async () => {
    for (const url of [
      "https://muse.ai/files/a.png",
      "https://cdn.files.muse.ai/a.png?sig=1&e=2",
      "https://scontent-icn2-1.xx.fbcdn.net/v/t39/a.jpg?oh=1",
    ]) {
      const r = await run(["python3", GW, "image", "early-post", url]);
      expect(r.code).toBe(0);
      expect(r.out.trim()).toBe("ATTACHED early-post /img/early-post.png 10 bytes image/png");
      expect(readLog(attachLog())).toBe(`early-post\n${url}\n`);
      expect(readLog(doriLog())).toBe("send\nlead\n--text\n[Muse] 그림 붙임 early-post\n");
      expect(lastAudit()).toMatchObject({ cmd: ["image"], outcome: "attached early-post" });
    }
  }, 20000);

  test("refuses other hosts, http, bad ids, video posts and posts that already have an image, without attaching", async () => {
    for (const args of [
      ["early-post", "https://evil.com/a.png"],
      ["early-post", "https://muse.ai.evil.com/a.png"],
      ["early-post", "https://evilmuse.ai/a.png"],
      ["early-post", "https://fbcdn.net.evil.com/a.png"],
      ["early-post", "https://muse.ai@evil.com/a.png"],
      ["early-post", "http://muse.ai/a.png"],
      ["early-post", "file:///etc/passwd"],
      ["Early-Post", "https://muse.ai/a.png"],
      ["../posts", "https://muse.ai/a.png"],
      ["a".repeat(61), "https://muse.ai/a.png"],
      ["no-such-post", "https://muse.ai/a.png"],
      ["video-post", "https://muse.ai/a.png"],
      ["has-image", "https://muse.ai/a.png"],
      ["early-post"],
    ]) {
      const r = await run(["python3", GW, "image", ...args]);
      expect(r.code).toBe(2);
      expect(r.out).toStartWith("REFUSED:");
      expect(lastAudit()).toMatchObject({ cmd: ["image"], outcome: expect.stringMatching(/^refused:/) });
    }
    expect(readLog(attachLog())).toBe("");
    expect(readLog(doriLog())).toBe("");
  }, 30000);

  test("passes the attach refusal back and does not tell the lead", async () => {
    attach('print("downloading")\nsys.exit("REFUSED not an image (text/html)")');
    const r = await run(["python3", GW, "image", "early-post", "https://muse.ai/a.png"]);
    expect(r.code).toBe(2);
    expect(r.out.trim()).toBe("REFUSED: not an image (text/html)");
    expect(readLog(doriLog())).toBe("");
  }, 10000);

  test("refuses a redirect off the allowed hosts or to http, and follows one that stays on them", async () => {
    for (const target of ["http://127.0.0.1:8080/admin", "https://evil.com/a.png", "https://muse.ai@10.0.0.1/a.png"]) {
      attach(redirectTo(target));
      const r = await run(["python3", GW, "image", "early-post", "https://muse.ai/a.png"]);
      expect(r.code).toBe(2);
      expect(r.out).toStartWith("REFUSED: redirect: url");
      expect(readLog(attachLog())).toBe("");
    }
    expect(readLog(doriLog())).toBe("");
    attach(redirectTo("https://cdn.muse.ai/a.png"));
    const r = await run(["python3", GW, "image", "early-post", "https://muse.ai/a.png"]);
    expect(r.code).toBe(0);
    expect(r.out).toStartWith("ATTACHED early-post");
  }, 20000);

  test("reports the attach but says so when telling the lead fails", async () => {
    stub(join(museHome(), ".local", "bin", "dori"), 'echo "lead pane gone"\nexit 1');
    const r = await run(["python3", GW, "image", "early-post", "https://muse.ai/a.png"]);
    expect(r.code).toBe(0);
    expect(r.out).toStartWith("ATTACHED early-post");
    expect(r.out).toContain("telling the lead failed: lead pane gone");
    expect(lastAudit().outcome).toBe("attached early-post; lead not told");
  }, 10000);

  test("refuses image after 20 attempts in an hour, refused ones included", async () => {
    for (let i = 0; i < 20; i++)
      expect((await run(["python3", GW, "image", "BAD", "https://muse.ai/a.png"])).code).toBe(2);
    const r = await run(["python3", GW, "image", "early-post", "https://muse.ai/a.png"]);
    expect(r.out.trim()).toBe("REFUSED: 20 image attempts in the last hour; try later");
    expect(readLog(attachLog())).toBe("");
  }, 30000);

  test("need-images lists posts without video, image or posting, by date, and never the first reply", async () => {
    const r = await run(["python3", GW, "coupas", "need-images"]);
    expect(r.code).toBe(0);
    expect(r.out.trim().split("\n")).toEqual([
      "early-post | 2026-11-30 12:30 | early-post first line of the body that r",
      "later-post | 2026-12-02 12:30 | later-post first line of the body that r",
    ]);
    expect(r.out).not.toContain("REPLY-");
    expect(r.out).not.toContain("coupang");
    expect(lastAudit()).toMatchObject({ cmd: ["coupas"], outcome: "need-images 2" });
    expect((await run(["python3", GW, "coupas", "other"])).out).toStartWith("REFUSED:");
  }, 10000);
});
