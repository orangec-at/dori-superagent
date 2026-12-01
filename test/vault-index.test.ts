import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parseHistory, type VaultHistory } from "../src/vault-git.ts";
import { excluded, groupOf, noPreview, vaultSource } from "../src/vault-index.ts";

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

function vault(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "dori-vault-"));
  roots.push(root);
  for (const [p, text] of Object.entries(files)) put(root, p, text);
  return root;
}
const put = (root: string, p: string, text: string): void => {
  mkdirSync(dirname(join(root, p)), { recursive: true });
  writeFileSync(join(root, p), text);
};
const counted = (h: VaultHistory = { last: new Map(), recent: [] }) => {
  const calls = { n: 0 };
  return {
    calls,
    read: async () => {
      calls.n++;
      return h;
    },
  };
};

describe("which notes the tab may show", () => {
  test("drafts and dot folders are left out; resources/raw is shown without text", () => {
    expect(excluded("draft/idea.md")).toBe(true);
    expect(excluded("life/draft/idea.md")).toBe(true);
    expect(excluded(".obsidian/workspace.md")).toBe(true);
    expect(excluded(".git/x.md")).toBe(true);
    expect(excluded("life/drafts.md")).toBe(false);
    expect(noPreview("resources/raw/book/ch1.md")).toBe(true);
    expect(noPreview("resources/notes.md")).toBe(false);
    expect([groupOf("Home.md"), groupOf("life/a.md"), groupOf("resources/raw/book/ch1.md")]).toEqual([
      "",
      "life",
      "resources/raw",
    ]);
  });
});

describe("vaultSource", () => {
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join("\n");
  const base = {
    "Home.md": `---\ntitle: home\n---\n${lines}\n[[Life Note]] [[Draft Idea]] [[Settings]]`,
    "life/Life Note.md": "back to [[Home]] and [raw](../resources/raw/book/ch1.md)",
    "draft/Draft Idea.md": "[[Home]]",
    ".obsidian/Settings.md": "[[Home]]",
    "resources/raw/book/ch1.md": "paid book text [[Home]]",
  };

  test("indexes the shown notes, links them and previews the first 20 lines after the front matter", async () => {
    const h = counted();
    const src = vaultSource(vault(base), h.read);
    await src.refresh();
    const ix = src.state().index!;
    expect(ix.notes.map((n) => n.path)).toEqual(["Home.md", "life/Life Note.md", "resources/raw/book/ch1.md"]);
    const note = (p: string) => ix.notes[ix.byPath.get(p)!]!;
    expect(note("Home.md").out.map((i) => ix.notes[i]!.path)).toEqual(["life/Life Note.md"]);
    expect(
      note("Home.md")
        .in.map((i) => ix.notes[i]!.path)
        .sort(),
    ).toEqual(["life/Life Note.md", "resources/raw/book/ch1.md"]);
    expect(ix.links).toBe(4);
    expect(note("Home.md").preview?.split("\n")).toEqual(lines.split("\n").slice(0, 20));
    expect(note("resources/raw/book/ch1.md").preview).toBeNull();
    expect(note("resources/raw/book/ch1.md").title).toBe("ch1");
  });

  test("a check with nothing changed keeps the index; a changed, added or removed note rebuilds it", async () => {
    const root = vault(base);
    const h = counted();
    const src = vaultSource(root, h.read);
    await src.refresh();
    const first = src.state().index;
    await src.refresh();
    expect(src.state().index).toBe(first);
    expect(h.calls.n).toBe(1);

    put(root, "life/Life Note.md", "no links any more");
    const later = new Date(Date.now() + 60_000);
    utimesSync(join(root, "life/Life Note.md"), later, later);
    put(root, "New.md", "[[Home]]");
    rmSync(join(root, "resources/raw/book/ch1.md"));
    await src.refresh();
    const ix = src.state().index!;
    expect(ix).not.toBe(first);
    expect(h.calls.n).toBe(2);
    expect(ix.notes.map((n) => n.path)).toEqual(["Home.md", "New.md", "life/Life Note.md"]);
    expect(ix.notes[ix.byPath.get("Home.md")!]!.in.map((i) => ix.notes[i]!.path)).toEqual(["New.md"]);
  });

  test("calls made while a check runs share it", async () => {
    const h = counted();
    const src = vaultSource(vault(base), h.read);
    await Promise.all([src.refresh(), src.refresh(), src.refresh()]);
    expect(h.calls.n).toBe(1);
  });

  test("dates come from each note's last commit, else the file time; recent commits keep only shown notes", async () => {
    const log =
      "\u00001764500000\tyeondo\tdori: log 11-30\n\nHome.md\ndraft/Draft Idea.md\n" +
      "\u00001764400000\tbrady\tolder\n\nHome.md\nlife/Life Note.md\n";
    const history = parseHistory(log, (p) => !excluded(p));
    const src = vaultSource(vault(base), async () => history);
    await src.refresh();
    const ix = src.state().index!;
    const home = ix.notes[ix.byPath.get("Home.md")!]!;
    expect(home.at).toBe(1764500000_000);
    expect(home.commit?.subject).toBe("dori: log 11-30");
    expect(ix.notes[ix.byPath.get("life/Life Note.md")!]!.commit?.author).toBe("brady");
    expect(ix.recent.map((c) => c.paths)).toEqual([["Home.md"], ["Home.md", "life/Life Note.md"]]);
  });

  test("a vault folder that does not exist leaves no index and says why", async () => {
    const lines: string[] = [];
    const src = vaultSource(join(tmpdir(), "dori-vault-missing-x"), counted().read, (l) => lines.push(l));
    await src.refresh();
    expect(src.state().index).toBeNull();
    expect(src.state().error).not.toBeNull();
    expect(lines[0]).toStartWith("VAULT_FAILED");
  });
});
