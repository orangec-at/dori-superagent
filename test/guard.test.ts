import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { main } from "../src/cli.ts";
import { findSecrets } from "../src/guard.ts";
import { setup } from "./harness-setup.ts";

const said: string[] = [];
const spies = (["log", "error"] as const).map((k) =>
  spyOn(console, k).mockImplementation((...a: unknown[]) => void said.push(a.join(" "))),
);
beforeEach(() => {
  said.length = 0;
});
afterAll(() => {
  for (const s of spies) s.mockRestore();
});

// Every token is made up and put together here, so that no scanner takes this file for a leak.
const fill = (n: number): string => "Ab3dE6gH9k".repeat(7).slice(0, n);
const j = (...parts: string[]): string => parts.join("");
const GITHUB = j("gh", "p_", fill(36));
const SECRETS: [string, string][] = [
  ["GitHub token", GITHUB],
  ["GitHub token", j("github", "_pat_", fill(50))],
  ["Slack token", j("xo", "xb-", "1234567890-", fill(24))],
  ["Slack token", j("xa", "pp-1-", fill(30))],
  ["Slack webhook", j("https://hooks.sl", "ack.com/services/T0/B0/", fill(24))],
  ["Discord bot token", j("M", fill(25), ".", fill(6), ".", fill(38))],
  ["Discord webhook", j("https://disc", "ord.com/api/webhooks/123456789012345678/", fill(60))],
  ["AWS access key", j("AK", "IA", "ABCDEFGHIJKLMNOP")],
  ["Anthropic key", j("sk-", "ant-", "api03-", fill(40))],
  ["OpenAI key", j("sk-", "proj-", fill(40))],
  ["OpenAI key", j("sk-", fill(48))],
  ["Google key", j("AI", "za", fill(35))],
  ["JWT", j("ey", "J", fill(20), ".ey", "J", fill(30), ".", fill(40))],
  ["private key", j("-----BEGIN ", "OPENSSH PRIVATE", " KEY-----")],
  ["database URL with password", j("postgres", "://app:", "hunter2@db.example.com/app")],
  ["database URL with password", j("redis", "://:", "p/w@d@cache:6379")],
  ["secret name=value", "export ACME_API_KEY='s3cret'"],
  ["secret name=value", "DB_PASSWORD = correcthorse"],
  ["secret name=value", "db_password=correcthorse"],
  ["secret name=value", "see https://acme.example/x?access_token=abc12345"],
  ["secret name=value", "run it with --token=abc12345"],
  ["secret name=value", "Environment=API_KEY=s3cretvalue1"],
  ["secret name=value", 'Environment="API_KEY=s3cretvalue1"'],
  ["secret name=value", "docker run --env=DB_PASSWORD=correcthorse1"],
  ["secret name=value", "https://acme.example/x?user=1&access_token=abc12345"],
  ["secret name=value", "CALLBACK=https://acme.example/x?access_token=abc12345"],
  ["private repository path", "~/workspace/sam-private/notes.md"],
  ["private repository path", "https://github.com/acme/sam-private"],
  ["private repository path", "out/sam-private-old.tar"],
  ["private repository path", "sam-private-old/notes.md"],
];

test("each kind of secret is found on its line, inside a sentence too", () => {
  for (const [kind, secret] of SECRETS) {
    expect([kind, findSecrets(`hello\n\n${secret}\nbye`)]).toEqual([kind, [{ kind, line: 3 }]]);
    if (kind !== "secret name=value")
      expect([secret, findSecrets(`값은 \`${secret}\` 입니다.`)]).toEqual([secret, [{ kind, line: 1 }]]);
  }
});

test("ids, hashes, links, names of secrets and stand-ins for their values pass", () => {
  for (const text of [
    "merged be6b0f4 (be6b0f4c0de0123456789abcdef0123456789abcd)",
    `sha256 ${"0a1b2c3d".repeat(8)}`,
    "slack:C0123ABCDEF:1731200000.000100",
    "discord:123456789012345678/234567890123456789",
    "https://board.example.ts.net:8446/?tab=docs&d=2027-01-02-plan",
    "123e4567-e89b-12d3-a456-426614174000",
    "DISCORD_BOT_TOKEN 을 bot.env 에 넣고 `DISCORD_BOT_TOKEN=` 줄을 확인",
    "GROK_WEBHOOK_URL=... 과 GROK_WEBHOOK_KEY=... 두 줄",
    "GH_TOKEN=$GH_TOKEN API_KEY=<your key> DB_PASSWORD=$(pass db) X_SECRET=값을-넣기 T_TOKEN=********",
    "MAX_TOKENS=300000 TOKEN_LIMIT=5000 SECRET_NAME=app-db PUBLIC_KEY=abcdef12",
    "const token = env.get(name); if (token === other1) token=next1();",
    "postgres://localhost:5432/app postgres://app:$PW@db/app postgres://app:<password>@db/app",
    "the repo is a private one: sam-private, private/notes.md",
    "task-force-of-the-century-and-then-some-more-words",
  ])
    expect([text, findSecrets(text)]).toEqual([text, []]);
});

/** A home whose bots and senders would show any text that got out. */
function home() {
  const { w, d } = setup();
  writeFileSync(
    join(d.store.root, "agents.json"),
    JSON.stringify([{ name: "endo", host: "", profile: "endo", role: "review", description: "" }]),
  );
  return { w, d, root: d.store.root };
}

test("reply, delegate and doc add stop before anything is sent, run or written, and never show the value", async () => {
  const { w, d, root } = home();
  const text = `done\nuse ${GITHUB}`;
  const file = join(root, "plan.md");
  writeFileSync(file, text);
  const before = readdirSync(root).sort();
  for (const [argv, where] of [
    [["reply", "discord:7", text], "text line 2"],
    [["reply", "board", text], "text line 2"],
    [["delegate", "endo", "--text", text], "text line 2"],
    [["delegate", "endo", "--detach", "--text", text], "text line 2"],
    [["delegate", "endo", "--detach", "--text-file", file], "text line 2"],
    [["doc", "add", file, "--title", "Plan"], "file line 2"],
    [["doc", "add", join(root, "brief.md"), "--title", GITHUB], "--title line 1"],
  ] as [string[], string][]) {
    const e = await main(argv, d).catch((e: unknown) => e);
    expect(String(e)).toContain(`GUARD_BLOCKED not sent, remove the secret first (values are not shown): ${where}`);
    expect(String(e)).toContain("GitHub token");
    expect(String(e)).not.toContain(GITHUB.slice(4, 12));
  }
  expect(w.calls).toEqual([]);
  expect(said).toEqual([]);
  expect(readdirSync(root).sort()).toEqual(before);
});

test("this machine's guard words block in any case; a word file others can read is refused", async () => {
  const { w, d, root } = home();
  mkdirSync(join(root, "secrets"));
  const words = join(root, "secrets", "guard-words");
  writeFileSync(words, "\nProject Falcon\n한글낱말\n", { mode: 0o600 });
  for (const text of ["about project falcon", "이것은 한글낱말이다".normalize("NFD")]) {
    const e = await main(["reply", "discord:7", text], d).catch((e: unknown) => e);
    expect(String(e)).toEndWith("text line 1: guard word");
  }
  expect(await main(["reply", "discord:7", "falcon only"], d)).toBe(0);
  expect(w.calls).toHaveLength(1);
  chmodSync(words, 0o644);
  await expect(main(["reply", "discord:7", "hello"], d)).rejects.toThrow("run chmod 600");
});

test("CLI: dori guard text exits 0 with GUARD_OK or 1 with the kind and line only", async () => {
  const root = mkdtempSync(join(tmpdir(), "dori-guard-"));
  const run = async (text: string) => {
    const p = Bun.spawn([process.execPath, resolve(import.meta.dir, "../src/cli.ts"), "guard", "text"], {
      env: { ...process.env, DORI_HOME: root, DORI_TELEMETRY: "0" },
      stdin: new Blob([text]),
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
    return { code: await p.exited, out, err };
  };
  expect(await run("배포 끝, be6b0f4")).toEqual({ code: 0, out: "GUARD_OK\n", err: "" });
  const blocked = await run(`a\nb ${GITHUB}`);
  expect(blocked).toEqual({
    code: 1,
    out: "",
    err: "GUARD_BLOCKED not sent, remove the secret first (values are not shown): text line 2: GitHub token\n",
  });
  expect(existsSync(join(root, "secrets"))).toBe(false);
});
