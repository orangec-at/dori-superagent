import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { start, tailnet } from "./board-setup.ts";

/** A 1×1 PNG: enough for the IHDR the list reads and for the preview. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

function picture(home: string, rel: string, at = 0): void {
  const path = join(home, "out", rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, PNG);
  if (at) utimesSync(path, at / 1000, at / 1000);
}

type Pic = { p: string; r: string; w: number; v: string; dp: number | null };
type Tile = { name: string; pics: Pic[]; from?: string };
type Board = { folder: string; date: string; tiles: Tile[] };
type Row = { key: string; label: string; boards: Board[] };

const list = async (url: string): Promise<Row[]> =>
  ((await (await fetch(`${url}/api/v1/sian`, { headers: tailnet() })).json()) as { rows: Row[] }).rows;

const pic = (url: string, p: string, s = ""): Promise<Response> =>
  fetch(`${url}/api/v1/sian/pic?p=${encodeURIComponent(p)}${s ? `&s=${s}` : ""}`, { headers: tailnet() });

test("the 시안판 list and pictures answer only a writer", async () => {
  const { url, home } = start();
  picture(home, "sf-star-tab-1222/a.png");
  expect((await fetch(`${url}/api/v1/sian`)).status).toBe(403);
  expect((await fetch(`${url}/api/v1/sian/pic?p=sf-star-tab-1222/a.png`)).status).toBe(403);
  expect((await fetch(`${url}/api/v1/sian`, { headers: tailnet() })).status).toBe(200);
  expect((await fetch(`${url}/api/v1/sian/x`, { headers: tailnet() })).status).toBe(404);
});

test("a screen's folded and unfolded sides pair by folder or by name, the paired screens first", async () => {
  const { url, home } = start();
  for (const rel of [
    "sf-star-tab-1222/compare/sheet.png",
    "sf-star-tab-1222/screens/fold360/s00-home.png",
    "sf-star-tab-1222/screens/open840/s00-home.png",
    "sf-star-tab-1222/screens/fold360-long/s00-home.png",
    "sf-star-tab-1222/impl/now/fold330/s00-home.png",
    "sf-star-tab-1222/impl/now/fold360/s00-home.png",
    "sf-star-tab-1222/shots/360-a.png",
    "sf-star-tab-1222/shots/840-a.png",
    "sf-star-tab-1222/impl/b-360.png",
    "sf-star-tab-1222/impl/b-840.png",
  ])
    picture(home, rel);
  const [now, star] = await list(url);
  const tiles = star!.boards[0]!.tiles;
  const sides = (name: string) => tiles.find((t) => t.name === name)?.pics.map((p) => `${p.v} ${p.dp ?? ""}`.trim());
  expect(sides("screens/s00-home")).toEqual(["fold 360", "open 840", "long 360"]);
  expect(sides("impl/now/s00-home")).toEqual(["fold 360", "fold 330"]);
  expect(sides("shots/a")).toEqual(["fold 360", "open 840"]);
  expect(sides("impl/b")).toEqual(["fold 360", "open 840"]);
  expect(sides("compare/sheet")).toEqual(["one"]);
  expect(tiles.slice(0, 3).map((t) => t.name)).toEqual(["impl/b", "screens/s00-home", "shots/a"]);
  expect(now!.label).toBe("지금 앱");
});

test("each 기능's row holds its folders newest first, and 지금 앱 the newest implemented screens last rendered first", async () => {
  const { url, home } = start();
  picture(home, "jaeil-app-writing-room-1213/01.png");
  picture(home, "sf-writing-room-1222/old.png", Date.UTC(2026, 11, 22, 1));
  picture(home, "sf-drafts-merge-1222/new.png", Date.UTC(2026, 11, 22, 3));
  picture(home, "sf-typing-ux-1217/impl/x.png");
  picture(home, "sf-ia-step2-1222/impl/fold360/c01.png", Date.UTC(2026, 11, 22, 2));
  picture(home, "sf-writing-room-1222/impl/g01.png", Date.UTC(2026, 11, 22, 5));
  picture(home, "sf-writing-room-1222/impl/compare/g01-vs-mock.png", Date.UTC(2026, 11, 22, 6));
  picture(home, "sf-ia-review-1221/screens/a.png");
  picture(home, "sf-something-new-1223/a.png");
  picture(home, "drawhatha-plan-1222/a.png");
  writeFileSync(join(home, "out", "sf-loose-1222.png"), PNG);
  const rows = await list(url);
  expect(rows.map((r) => r.label)).toEqual(["지금 앱", "글방", "주기", "IA", "기타"]);
  const folders = (label: string) => rows.find((r) => r.label === label)?.boards.map((b) => b.folder);
  expect(folders("글방")).toEqual([
    "sf-writing-room-1222",
    "sf-drafts-merge-1222",
    "sf-typing-ux-1217",
    "jaeil-app-writing-room-1213",
  ]);
  expect(folders("기타")).toEqual(["sf-something-new-1223"]);
  const now = rows[0]!.boards[0]!;
  expect(now.date).toBe("12.22");
  expect(now.tiles.map((t) => `${t.from} ${t.name}`)).toEqual([
    "sf-writing-room-1222 impl/g01",
    "sf-ia-step2-1222 impl/c01",
  ]);
  expect(JSON.stringify(rows)).not.toContain('"at"');
});

test("a picture is served only from inside a 재일 앱 folder: a preview first, the original on ask", async () => {
  const { url, home } = start();
  picture(home, "sf-star-tab-1222/screens/fold360/a.png");
  picture(home, "drawhatha-plan-1222/a.png");
  writeFileSync(join(home, "out", "sf-star-tab-1222", "notes.md"), "# 별");
  const outside = mkdtempSync(join(tmpdir(), "dori-sian-"));
  try {
    writeFileSync(join(outside, "secret.png"), PNG);
    symlinkSync(join(outside, "secret.png"), join(home, "out", "sf-star-tab-1222", "link.png"));
    symlinkSync(outside, join(home, "out", "sf-outside-1222"));
    symlinkSync(
      join(home, "out", "drawhatha-plan-1222", "a.png"),
      join(home, "out", "sf-star-tab-1222", "next-door.png"),
    );
    symlinkSync(join(home, "out", "gone"), join(home, "out", "sf-broken-1222"));
    expect((await list(url)).flatMap((r) => r.boards.map((b) => b.folder))).toEqual(["sf-star-tab-1222"]);

    const preview = await pic(url, "sf-star-tab-1222/screens/fold360/a.png");
    expect(preview.status).toBe(200);
    expect(preview.headers.get("content-type")).toBe("image/webp");
    const original = await pic(url, "sf-star-tab-1222/screens/fold360/a.png", "o");
    expect(original.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await original.arrayBuffer()).equals(PNG)).toBe(true);

    for (const p of [
      "sf-star-tab-1222/../drawhatha-plan-1222/a.png",
      "sf-star-tab-1222/screens/../../../secret.png",
      "drawhatha-plan-1222/a.png",
      "sf-star-tab-1222/notes.md",
      "sf-star-tab-1222/link.png",
      "sf-outside-1222/secret.png",
      "sf-star-tab-1222/next-door.png",
      "sf-broken-1222/a.png",
      "sf-star-tab-1222//screens/fold360/a.png",
      "/etc/passwd.png",
      "",
    ])
      expect([p, (await pic(url, p, "o")).status]).toEqual([p, 404]);
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
});

test("a 12.30 판 rendered in December sorts before a 01.05 one rendered in January, and 지금 앱 is January's", async () => {
  const { url, home } = start();
  picture(home, "sf-writing-room-1230/impl/g01.png", Date.UTC(2026, 11, 30, 3));
  picture(home, "sf-writing-room-0105/impl/g02.png", Date.UTC(2027, 0, 5, 3));
  picture(home, "sf-drafts-merge-1231/a.png", Date.UTC(2027, 0, 2, 3));
  const rows = await list(url);
  expect(rows[1]!.boards.map((b) => b.folder)).toEqual([
    "sf-writing-room-0105",
    "sf-drafts-merge-1231",
    "sf-writing-room-1230",
  ]);
  expect(rows[0]!.boards[0]!.tiles.map((t) => t.from)).toEqual(["sf-writing-room-0105"]);
});

test("a picture rendered again under the same name gets a new version, its new original and one preview", async () => {
  const { url, home } = start();
  const rel = "sf-star-tab-1222/screens/fold360/a.png";
  picture(home, rel, Date.UTC(2026, 11, 22, 1));
  const first = (await list(url))[0]!.boards[0]!.tiles[0]!.pics[0]!;
  expect((await pic(url, rel)).status).toBe(200);
  const wider = await Bun.file(join(home, "out", rel))
    .image()
    .resize(3)
    .png()
    .bytes();
  writeFileSync(join(home, "out", rel), wider);
  utimesSync(join(home, "out", rel), Date.UTC(2026, 11, 22, 2) / 1000, Date.UTC(2026, 11, 22, 2) / 1000);
  const again = (await list(url))[0]!.boards[0]!.tiles[0]!.pics[0]!;
  expect(again.r).not.toBe(first.r);
  expect(again.w).toBe(3);
  expect(Buffer.from(await (await pic(url, rel, "o")).arrayBuffer()).equals(Buffer.from(wider))).toBe(true);
  expect((await pic(url, rel)).status).toBe(200);
  expect(readdirSync(join(home, "board", "sian-thumbs"))).toHaveLength(1);
});
