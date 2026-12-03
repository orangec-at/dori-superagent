import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { main } from "../src/cli.ts";
import { readPictures } from "../src/doc-assets.ts";
import { addDoc } from "../src/docs.ts";
import { renderMd } from "../src/docs-md.ts";
import { Refusal } from "../src/refusal.ts";
import { NOW, start, tailnet } from "./board-setup.ts";
import { setup } from "./harness-setup.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 4, 5]);
const ID = "2026-12-03-plan";

const said: string[] = [];
const log = spyOn(console, "log").mockImplementation((...a: unknown[]) => void said.push(a.join(" ")));
afterEach(() => {
  said.length = 0;
});
afterAll(() => log.mockRestore());

test("only the document's own assets/<name> becomes an <img> that opens full size; every other image is its alt text", () => {
  const html = (md: string): string => renderMd(md, ID).html;
  expect(html('![구조 "그림" <b>](assets/lane-flow.png)')).toBe(
    '<p><a class="fig" href="/docs/asset?d=2026-12-03-plan&amp;f=lane-flow.png" target="_blank" rel="noopener noreferrer">' +
      '<img src="/docs/asset?d=2026-12-03-plan&amp;f=lane-flow.png" alt="구조 &quot;그림&quot; &lt;b&gt;" loading="lazy"></a></p>',
  );
  expect(html('- ![a](<assets/a.webp> "t")')).toContain('<img src="/docs/asset?d=2026-12-03-plan&amp;f=a.webp"');
  for (const bad of [
    "https://example.com/a.png",
    "assets/../2026-01-01-x/a.png",
    "../assets/a.png",
    "/docs/asset?d=2026-01-01-x&f=a.png",
    "/home/a.png",
    "assets/sub/a.png",
    "assets/.hidden.png",
    "assets/a.svg",
    "javascript:alert`1`",
  ])
    expect(html(`![대체](${bad})`)).toBe("<p>[그림: 대체]</p>");
  expect(renderMd("![대체](assets/a.png)").html).toBe("<p>[그림: 대체]</p>");
  expect(html("<img src=assets/a.png>")).toBe("<p>&lt;img src=assets/a.png&gt;</p>");
});

test("GET /docs/asset answers the picture to a known host, 404 for a path out, a bad id or a missing file", async () => {
  const { url, home } = start();
  addDoc(
    home,
    "![a](assets/a.png)",
    { title: "t", name: "a.md", id: ID, pictures: [{ name: "a.png", bytes: PNG }] },
    NOW,
  );
  const get = (q: string, h = tailnet()) => fetch(`${url}/docs/asset?${q}`, { headers: h });
  const ok = await get(`d=${ID}&f=a.png`);
  expect(ok.status).toBe(200);
  expect(ok.headers.get("content-type")).toBe("image/png");
  expect(ok.headers.get("cache-control")).toBe("private, max-age=300");
  expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
  expect(new Uint8Array(await ok.arrayBuffer())).toEqual(PNG);
  writeFileSync(join(home, "secret.png"), PNG);
  symlinkSync(join(home, "secret.png"), join(home, "docs", "assets", ID, "link.png"));
  for (const q of [
    `d=${ID}&f=..%2F..%2F..%2Fsecret.png`,
    `d=${ID}&f=..png`,
    `d=..%2F..&f=secret.png`,
    `d=${ID}&f=link.png`,
    `d=${ID}&f=none.png`,
    `d=2026-12-03-other&f=a.png`,
    `d=${ID}`,
  ])
    expect((await get(q)).status).toBe(404);
  const out = await get(`d=${ID}&f=a.png`, tailnet({ host: "evil.example.com" }));
  expect(out.status).toBe(403);
  expect(await out.text()).not.toContain("PNG");
  const page = await (await fetch(`${url}/?tab=docs&d=${ID}`, { headers: tailnet() })).text();
  expect(page).toContain('<img src="/docs/asset?d=2026-12-03-plan&amp;f=a.png" alt="a" loading="lazy">');
});

test("doc add --image copies the pictures into docs/assets/<id>; the same id again keeps the old set in .history", async () => {
  const { d } = setup();
  const home = d.store.root;
  const file = join(home, "plan.md");
  writeFileSync(file, "![a](assets/a.png)\n");
  writeFileSync(join(home, "a.png"), PNG);
  writeFileSync(join(home, "b.jpg"), JPG);
  const add = (...more: string[]) => main(["doc", "add", file, "--title", "계획", "--id", ID, ...more], d);
  expect(await add("--image", join(home, "a.png"), "--image", join(home, "b.jpg"))).toBe(0);
  const assets = join(home, "docs", "assets", ID);
  expect(readdirSync(assets).sort()).toEqual(["a.png", "b.jpg"]);
  expect(new Uint8Array(readFileSync(join(assets, "a.png")))).toEqual(PNG);
  expect(await add("--image", join(home, "b.jpg"))).toBe(0);
  expect(readdirSync(assets)).toEqual(["b.jpg"]);
  const kept = readdirSync(join(home, "docs", ".history", ID)).sort();
  expect(kept).toHaveLength(2);
  expect(kept[0]!.endsWith(".assets") && readdirSync(join(home, "docs", ".history", ID, kept[0]!)).sort()).toEqual([
    "a.png",
    "b.jpg",
  ]);
  expect(await add()).toBe(0);
  expect(existsSync(assets)).toBe(false);
});

test("an --image that is missing, not an image, mislabelled, too big, oddly named or given twice is refused first", async () => {
  const { d } = setup();
  const home = d.store.root;
  mkdirSync(join(home, "p"));
  const at = (name: string, bytes: Uint8Array | string) => {
    writeFileSync(join(home, "p", name), bytes);
    return join(home, "p", name);
  };
  expect(() => readPictures([join(home, "p", "none.png")])).toThrow("cannot read");
  expect(() => readPictures([at("x.gif", "GIF89a")])).toThrow("--image name must be");
  expect(() => readPictures([at(".x.png", PNG)])).toThrow("--image name must be");
  expect(() => readPictures([at("fake.png", JPG)])).toThrow("not the image its name says");
  expect(() => readPictures([at("big.png", new Uint8Array(10 * 1024 * 1024 + 1))])).toThrow("larger than 10 MB");
  expect(() => readPictures([at("a.png", PNG), join(home, "p", "a.png")])).toThrow("given twice");
  const file = at("plan.md", "x");
  await expect(
    main(["doc", "add", file, "--title", "t", "--id", ID, "--image", join(home, "p", "fake.png")], d),
  ).rejects.toThrow(Refusal);
  expect(existsSync(join(home, "docs", `${ID}.md`))).toBe(false);
});
