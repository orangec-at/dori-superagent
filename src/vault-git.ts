/** One commit that changed notes: when (epoch ms), who, its subject line and the note paths it touched. */
export type VaultCommit = { at: number; author: string; subject: string; paths: string[] };
/** The vault's git history as the 옵시디언 tab uses it: each note's last commit, and the newest commits. */
export type VaultHistory = { last: Map<string, VaultCommit>; recent: VaultCommit[] };

const RECENT = 20;
export const NO_HISTORY: VaultHistory = { last: new Map(), recent: [] };

/** `git log --format=%x00%ct%x09%an%x09%s --name-only` read newest first; `keep` says which paths are notes. */
export function parseHistory(log: string, keep: (path: string) => boolean): VaultHistory {
  const last = new Map<string, VaultCommit>();
  const recent: VaultCommit[] = [];
  for (const block of log.split("\0").slice(1)) {
    const [head = "", ...names] = block.split("\n");
    const [ct = "", author = "", ...subject] = head.split("\t");
    const at = Number(ct) * 1000;
    if (!Number.isFinite(at)) continue;
    const paths = names.filter((n) => n !== "" && keep(n));
    if (!paths.length) continue;
    const c = { at, author, subject: subject.join("\t"), paths };
    if (recent.length < RECENT) recent.push(c);
    for (const p of paths) if (!last.has(p)) last.set(p, c);
  }
  return { last, recent };
}

/** Reads the history of the vault at `root` without changing it; a folder that is not a git work tree has none. */
export async function readHistory(root: string, keep: (path: string) => boolean): Promise<VaultHistory> {
  const git = Bun.spawn(
    [
      "git",
      "-C",
      root,
      "-c",
      "core.quotePath=false",
      "log",
      "--format=%x00%ct%x09%an%x09%s",
      "--name-only",
      "--",
      "*.md",
    ],
    { stdout: "pipe", stderr: "ignore" },
  );
  const out = await new Response(git.stdout).text();
  return (await git.exited) === 0 ? parseHistory(out, keep) : NO_HISTORY;
}
