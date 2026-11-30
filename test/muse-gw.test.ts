import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// scripts/muse/muse-gw and dori-muse-reply run against a throwaway HOME; `dori` and `dori-notify` are stubs there.
const GW = join(import.meta.dir, "..", "scripts", "muse", "muse-gw");
const REPLY = join(import.meta.dir, "..", "scripts", "muse", "dori-muse-reply");
const WAITING = "(waiting up to";

let home = "";
const env = () => ({ HOME: home, PATH: process.env["PATH"] ?? "/usr/bin:/bin" });

function stub(path: string, body: string) {
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "muse-gw-"));
  mkdirSync(join(home, ".dori", "muse"), { recursive: true });
  mkdirSync(join(home, ".dori", "bin"), { recursive: true });
  mkdirSync(join(home, ".local", "bin"), { recursive: true });
  stub(join(home, ".dori", "bin", "dori-notify"), "exit 0");
  stub(join(home, ".local", "bin", "dori"), 'echo "SENT m1"');
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const gw = (...args: string[]) =>
  Bun.spawn(["python3", GW, ...args], { env: env(), stdin: "ignore", stdout: "pipe", stderr: "pipe" });

async function run(cmd: string[]) {
  const p = Bun.spawn(cmd, { env: env(), stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, code };
}
const reply = (text: string) => run(["python3", REPLY, text]);

/** Resolves once the waiter has checked the inbox, found nothing new and started waiting (it says so on stderr). */
async function untilWaiting(p: ReturnType<typeof gw>) {
  const reader = p.stderr.getReader();
  const dec = new TextDecoder();
  let seen = "";
  while (!seen.includes(WAITING)) {
    const { value, done } = await reader.read();
    if (done) throw new Error(`waiter exited before waiting; stderr: ${seen}`);
    seen += dec.decode(value);
  }
  reader.releaseLock();
}

const lastAudit = () => {
  const lines = readFileSync(join(home, ".dori", "muse", "audit.jsonl"), "utf8")
    .trim()
    .split("\n");
  return JSON.parse(lines.at(-1)!) as { cmd: string[]; outcome: string };
};

describe("muse-gw inbox --wait", () => {
  test("returns as soon as dori-muse-reply adds a reply during the wait, and audits the wait", async () => {
    const waiter = gw("inbox", "--wait", "30");
    await untilWaiting(waiter);
    const started = performance.now();
    expect((await reply("lead says hi")).code).toBe(0);
    const [out, code] = await Promise.all([new Response(waiter.stdout).text(), waiter.exited]);
    expect(code).toBe(0);
    expect(performance.now() - started).toBeLessThan(5000);
    expect(out).toContain("lead says hi");
    expect(lastAudit()).toMatchObject({ cmd: ["inbox"], outcome: expect.stringMatching(/^read 1 waited \d+s$/) });
    expect((await run(["python3", GW, "inbox"])).out).toContain("(no new replies)");
  }, 20000);

  test("prints (no new replies) when the wait runs out", async () => {
    const r = await run(["python3", GW, "inbox", "--wait", "1"]);
    expect(r.code).toBe(0);
    expect(r.out.trim()).toBe("(no new replies)");
    expect(lastAudit().outcome).toMatch(/^read 0 waited [12]s$/);
  }, 10000);

  test("returns at once without waiting when a reply is already unread", async () => {
    await reply("already here");
    const r = await run(["python3", GW, "inbox", "--wait", "30"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("already here");
    expect(r.err).not.toContain(WAITING);
    expect(lastAudit().outcome).toBe("read 1 waited 0s");
  }, 10000);

  test("send is not blocked while another inbox --wait is waiting", async () => {
    const waiter = gw("inbox", "--wait", "30");
    await untilWaiting(waiter);
    const sent = await run(["python3", GW, "send", "please look at PR 7"]);
    expect(sent.code).toBe(0);
    expect(sent.out).toContain("SENT");
    expect(waiter.exitCode).toBeNull();
    await reply("on it");
    const [out, code] = await Promise.all([new Response(waiter.stdout).text(), waiter.exited]);
    expect(code).toBe(0);
    expect(out).toContain("on it");
  }, 20000);

  test("refuses --wait with --all and out-of-range or missing seconds, without waiting", async () => {
    for (const args of [
      ["--wait", "5", "--all"],
      ["--all", "--wait", "5"],
      ["--wait", "0"],
      ["--wait", "56"],
      ["--wait", "x"],
      ["--wait"],
    ]) {
      const r = await run(["python3", GW, "inbox", ...args]);
      expect(r.code).toBe(2);
      expect(r.out).toStartWith("REFUSED:");
      expect(r.err).not.toContain(WAITING);
      expect(lastAudit().outcome).toStartWith("refused:");
    }
  }, 20000);
});

// coupas-image-attach and dori are stubs that record their arguments, so nothing touches the network.
describe("muse-gw image and coupas need-images", () => {
  const coupas = () => join(home, ".dori", "coupas-copy");
  const attachLog = () => join(home, "attach.args");
  const doriLog = () => join(home, "dori.args");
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
    stub(join(home, ".dori", "bin", "coupas-image-attach"), `printf '%s\\n' "$@" > "${attachLog()}"\necho "ATTACHED $1 /img/$1.png 10 bytes image/png"`);
    stub(join(home, ".local", "bin", "dori"), `printf '%s\\n' "$@" > "${doriLog()}"\necho "SENT m1"`);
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
    stub(join(home, ".dori", "bin", "coupas-image-attach"), 'echo "REFUSED not an image (text/html)" >&2\nexit 1');
    const r = await run(["python3", GW, "image", "early-post", "https://muse.ai/a.png"]);
    expect(r.code).toBe(2);
    expect(r.out.trim()).toBe("REFUSED: not an image (text/html)");
    expect(readLog(doriLog())).toBe("");
  }, 10000);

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
