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

test("a post without an image: no picture and no picture download anywhere", async () => {
  const s = start();
  postsIn(s.home);
  const html = await page(s.url);
  const list = html.slice(0, html.indexOf('<main class="pane">'));
  expect(list).not.toContain("/coupas/image");
  expect(list).not.toContain("<img");
  expect((await fetch(`${s.url}/coupas/image?id=2026-11-13-1230-cable-tidy`, { headers: tailnet() })).status).toBe(404);
});

test("a post with an image: the card shows it with a download beside it, served by id with the type its extension names", async () => {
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
  const cardOf = (id: string): string =>
    list.slice(list.indexOf(`id="cp-${id}"`), list.indexOf("</article>", list.indexOf(`id="cp-${id}"`)));
  expect(cardOf("2026-11-13-1230-cable-tidy")).toContain(
    '<div class="thm"><img src="/coupas/image?id=2026-11-13-1230-cable-tidy" alt="" loading="lazy"><a class="cpbtn" href="/coupas/image?id=2026-11-13-1230-cable-tidy" download>다운로드</a></div>',
  );
  // The card with a video but no image shows no picture.
  expect(cardOf("2026-11-13-1900-drain-strainer")).not.toContain("/coupas/image");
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
