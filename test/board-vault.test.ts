import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { NO_HISTORY } from "../src/vault-git.ts";
import { vaultSource } from "../src/vault-index.ts";
import { start, tailnet } from "./board-setup.ts";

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
  test("is shown only to an allowed login on an allowed device, like the board's writes", async () => {
    const { url } = await ready();
    const stranger = await page(url, "", tailnet({ "x-forwarded-for": "100.64.0.99" }));
    expect(stranger).toContain("허용된 계정·기기로 열어야 vault 를 볼 수 있어요.");
    expect(stranger).not.toContain("Life Note");
    expect(await page(url, "", {})).not.toContain("Life Note");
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
