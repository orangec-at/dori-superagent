import { describe, expect, test } from "bun:test";
import { linkResolver, parseLinks } from "../src/vault-links.ts";

describe("parseLinks", () => {
  test("wiki links drop their alias and anchor; embeds count; other files and self anchors do not", () => {
    const text = [
      "[[Plain]] and [[With Alias|별칭]] and [[Heading#Section]] and [[Block#^abc|x]]",
      "![[Embedded]] ![[picture.png]] [[#Only Anchor]] [[folder/Deep Note]]",
      "| table | [[Tabled\\|alias]] |",
    ].join("\n");
    expect(parseLinks(text).wiki).toEqual([
      "Plain",
      "With Alias",
      "Heading",
      "Block",
      "Embedded",
      "folder/Deep Note",
      "Tabled",
    ]);
  });

  test("markdown links: relative, angle-bracketed and %-encoded paths; web, anchor-only and attachment links are left out", () => {
    const text =
      "[a](../b/Other.md) [b](<My Note.md>) [c](My%20Note.md#sec) [d](https://example.com/x.md) " +
      '[e](#local) [f](pic.png) [g](mailto:x@y.z) [h](Plain "title")';
    expect(parseLinks(text).md).toEqual(["../b/Other.md", "My Note.md", "My Note.md", "Plain"]);
  });

  test("links inside fenced code and inline code are not links", () => {
    const text = "before [[Real]]\n```md\n[[InFence]] [x](fence.md)\n```\n`[[Inline]]` after [y](real.md)";
    expect(parseLinks(text)).toEqual({ wiki: ["Real"], md: ["real.md"] });
  });
});

describe("linkResolver", () => {
  const paths = ["Note.md", "a/Note.md", "a/b/Note.md", "a/b/Only.md", "c/Readme.md", "c/d/Other.md", "x/Readme.md"];
  const resolve = linkResolver(paths);

  test("a name picks the note in the linking note's folder, else the shortest path, ignoring case", () => {
    expect(resolve("Note", "z/From.md", false)).toBe("Note.md");
    expect(resolve("note", "a/b/From.md", false)).toBe("a/b/Note.md");
    expect(resolve("Only", "Home.md", false)).toBe("a/b/Only.md");
    expect(resolve("readme", "Home.md", false)).toBe("c/Readme.md");
    expect(resolve("Missing", "Home.md", false)).toBeNull();
  });

  test("a path is read from the vault root, else as the end of a longer path", () => {
    expect(resolve("a/Note", "Home.md", false)).toBe("a/Note.md");
    expect(resolve("b/Note", "Home.md", false)).toBe("a/b/Note.md");
    expect(resolve("x/Readme.md", "Home.md", false)).toBe("x/Readme.md");
  });

  test("a markdown link is relative to the linking note, then from the root, then a name", () => {
    expect(resolve("../d/Other.md", "c/x/From.md", true)).toBe("c/d/Other.md");
    expect(resolve("d/Other.md", "c/From.md", true)).toBe("c/d/Other.md");
    expect(resolve("c/Readme.md", "a/From.md", true)).toBe("c/Readme.md");
    expect(resolve("Only.md", "Home.md", true)).toBe("a/b/Only.md");
    expect(resolve("../../Note.md", "Home.md", true)).toBeNull();
  });
});
