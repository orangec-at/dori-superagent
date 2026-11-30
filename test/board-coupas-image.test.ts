import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HOST, start, tailnet } from "./board-setup.ts";

const FIXTURE = readFileSync(join(import.meta.dir, "fixtures", "coupas-posts.json"), "utf8");
type Fixture = { posts: { image?: string }[] };

/** The fixture in DORI_HOME/coupas-copy/posts.json, its paths pointed into this DORI_HOME, edited first. */
function postsIn(home: string, edit: (f: Fixture) => void = () => {}): void {
  const f = JSON.parse(FIXTURE.replaceAll("DORI_HOME", home)) as Fixture;
  edit(f);
  mkdirSync(join(home, "coupas-copy"), { recursive: true });
  writeFileSync(join(home, "coupas-copy", "posts.json"), JSON.stringify(f));
}
const fileIn = (home: string, rel: string, bytes: string): string => {
  const path = join(home, rel);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, bytes);
  return path;
};
const page = async (url: string): Promise<string> => (await fetch(`${url}/?tab=coupas`, { headers: tailnet() })).text();

test("a post without an image: its upload-table line is as before, four cells and no picture button", async () => {
  const s = start();
  postsIn(s.home);
  const html = await page(s.url);
  const list = html.slice(0, html.indexOf('<main class="pane">'));
  expect(list).not.toContain("/coupas/image");
  expect(list).not.toContain("그림</a>");
  expect(list).not.toContain('class="cpbc img"');
  expect([...list.matchAll(/<div class="cpbc">/g)].length).toBe(4);
  expect((await fetch(`${s.url}/coupas/image?id=2026-11-13-1230-cable-tidy`, { headers: tailnet() })).status).toBe(404);
});

test("a post with an image: a picture button on its line, served by id with the type its extension names", async () => {
  const s = start();
  const png = fileIn(s.home, "out/muse/cable.png", "png-bytes");
  const jpg = fileIn(s.home, "out/muse/sponge.JPG", "jpg-bytes");
  const webp = fileIn(s.home, "out/muse/lunch.webp", "webp-bytes");
  postsIn(s.home, (f) => {
    f.posts[1]!.image = png;
    f.posts[2]!.image = webp;
    f.posts[3]!.image = jpg;
  });
  const html = await page(s.url);
  const list = html.slice(0, html.indexOf('<main class="pane">'));
  const from = list.indexOf('data-post="2026-11-13-1230-cable-tidy"');
  const line = list.slice(from, list.indexOf('<div class="cpbr', from + 1));
  expect(line).toContain('<div class="cpbc img">');
  expect(line).toContain('<a class="cpbtn" href="/coupas/image?id=2026-11-13-1230-cable-tidy" download>그림</a>');
  // The line with a video but no image keeps its four cells.
  const drain = list.slice(list.indexOf('data-post="2026-11-13-1900-drain-strainer"'));
  expect(drain.slice(0, drain.indexOf('<div class="cpbr', 1))).not.toContain("/coupas/image");
  for (const [id, type, name, bytes] of [
    ["2026-11-13-1230-cable-tidy", "image/png", "2026-11-13-1230-cable-tidy.png", "png-bytes"],
    ["2026-11-12-1900-sponge", "image/jpeg", "2026-11-12-1900-sponge.jpg", "jpg-bytes"],
    ["2026-11-14-2130-lunch-box", "image/webp", "2026-11-14-2130-lunch-box.webp", "webp-bytes"],
  ]) {
    const res = await fetch(`${s.url}/coupas/image?id=${id}`, { headers: { host: HOST } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe(type!);
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${name}"`);
    expect(await res.text()).toBe(bytes!);
  }
});

test("an image outside DORI_HOME, through a symlink, or of another type is refused", async () => {
  const s = start();
  const other = start();
  const outside = fileIn(other.home, "out/secret.png", "secret");
  mkdirSync(join(s.home, "out", "muse"), { recursive: true });
  symlinkSync(outside, join(s.home, "out", "muse", "link.png"));
  const svg = fileIn(s.home, "out/muse/pic.svg", "<svg/>");
  postsIn(s.home, (f) => {
    f.posts[0]!.image = outside;
    f.posts[1]!.image = join(s.home, "out", "muse", "link.png");
    f.posts[2]!.image = svg;
    f.posts[3]!.image = "out/muse/pic.png";
  });
  const get = (q: string, headers = tailnet()) => fetch(`${s.url}/coupas/image?${q}`, { headers });
  for (const q of [
    "id=2026-11-13-1900-drain-strainer",
    "id=2026-11-13-1230-cable-tidy",
    "id=2026-11-14-2130-lunch-box",
    "id=2026-11-12-1900-sponge",
    "id=nope",
    `path=${encodeURIComponent(outside)}`,
  ]) {
    const res = await get(q);
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("secret");
  }
  expect((await get("id=2026-11-13-1900-drain-strainer", { host: "evil.example" })).status).toBe(403);
});
