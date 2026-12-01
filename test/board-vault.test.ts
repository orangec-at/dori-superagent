import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { NO_HISTORY } from "../src/vault-git.ts";
import { vaultSource } from "../src/vault-index.ts";
import { BOT_MACHINE, post, start, tailnet } from "./board-setup.ts";

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

async function ready() {
  const root = mkdtempSync(join(tmpdir(), "dori-vault-"));
  roots.push(root);
  const files: Record<string, string> = {
    "Home.md": "# 홈\n<script>alert(1)</script>\n[[Life Note]]",
    "life/Life Note.md": "[[Home]] [[Book]]",
    "resources/raw/Book.md": "SECRET PAID TEXT",
    "draft/Hidden.md": "[[Home]]",
  };
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), text);
  }
  const vault = vaultSource(root, async () => NO_HISTORY);
  await vault.refresh();
  return start({ vault });
}
const page = async (url: string, query: string, headers: Record<string, string> = tailnet()): Promise<string> =>
  (await fetch(`${url}/?tab=vault${query}`, { headers })).text();

describe("the 옵시디언 tab", () => {
  test("is shown to an allowed tailnet login on any device, which still may not write", async () => {
    const { url, sent, logs } = await ready();
    const otherDevice = tailnet({ "x-forwarded-for": BOT_MACHINE });
    const html = await page(url, "", otherDevice);
    expect(html).toContain('aria-label="폴더 지도, 점 4개"');
    expect(html).not.toMatch(/name="csrf" value="[0-9a-f]+"/);
    const decide = await post(url, "/decide", { csrf: "0".repeat(64), id: "vg-analytics", choice: "A" }, otherDevice);
    expect(decide.status).toBe(403);
    const request = await post(url, "/request", { csrf: "0".repeat(64), text: "x" }, otherDevice);
    expect(request.status).toBe(403);
    expect(sent).toEqual([]);
    expect(logs.filter((l) => l.includes(" 403 ")).map((l) => l.split(" ").at(-1))).toEqual(["node", "node"]);
  });

  test("is locked without a login header, for a login not allowed, and on loopback", async () => {
    const { url } = await ready();
    const refused: [string, Record<string, string>][] = [
      ["no headers", {}],
      ["no login", tailnet({ "tailscale-user-login": "" })],
      ["other login", tailnet({ "tailscale-user-login": "someone@example.com" })],
      ["loopback", tailnet({ host: "127.0.0.1:8446" })],
    ];
    for (const [why, headers] of refused) {
      const html = await page(url, "", headers);
      expect([why, html.includes("재일 님 tailnet 계정"), html.includes("Life Note")]).toEqual([why, true, false]);
    }
  });

  test("says so when the board has no vault", async () => {
    const { url } = start();
    expect(await page(url, "")).toContain("옵시디언 vault 가 연결되어 있지 않아요.");
  });

  test("opens on the folder map with the vault's numbers; drafts are not on it", async () => {
    const html = await page((await ready()).url, "");
    expect(html).toContain('class="tab on" href="/?tab=vault"');
    expect(html).toContain('aria-label="폴더 지도, 점 4개"');
    expect(html).toMatch(/<b>3<\/b><span>노트<\/span><\/div><div><b>3<\/b><span>링크/);
    expect(html).not.toContain("Hidden");
    expect(html).toContain('href="/?tab=vault&amp;f=life"');
  });

  test("finds notes by title and opens one: its links, its path and its first lines, escaped", async () => {
    const { url } = await ready();
    const found = await page(url, "&q=life");
    expect(found).toContain("찾은 노트 <span>1</span>");
    expect(found).toContain('href="/?tab=vault&amp;q=life&amp;n=life%2FLife+Note.md"');
    const open = await page(url, "&n=Home.md");
    expect(open).toContain('aria-label="노트 그래프, 점 3개"');
    expect(open).toContain('<p class="vpath">Home.md</p>');
    expect(open).toContain("나가는 링크 1");
    expect(open).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(open).not.toContain("<script>alert(1)");
  });

  test("never shows the text of a note under resources/raw", async () => {
    const html = await page((await ready()).url, "&n=resources%2Fraw%2FBook.md");
    expect(html).toContain('<p class="vpath">resources/raw/Book.md</p>');
    expect(html).toContain("본문 미리보기를 보여 주지 않아요");
    expect(html).not.toContain("SECRET PAID TEXT");
  });

  test("an unknown note falls back to the folder map", async () => {
    const html = await page((await ready()).url, "&n=nope.md");
    expect(html).toContain("찾을 수 없는 노트예요.");
    expect(html).toContain('aria-label="폴더 지도, 점 4개"');
  });
});
