/**
 * Builds the /app shell (web/app/main.tsx) into assets/board/app with React 19 while the rest of the repository stays on
 * React 18 (docs/design/board-app.md 2.5): every `react`, `react-dom` and subpath import in the bundle, Astryx's and
 * react-dom's own included, resolves to the `react19` / `react-dom19` aliases, so one React is in the tree. Astryx's
 * stylesheet is copied as published (bun's CSS bundler drops its @property rules). Every file name carries a hash and
 * manifest.json names the entry and stylesheets the shell page links.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const OUT = join(ROOT, "assets", "board", "app");
const REACT = /^react(-dom)?(\/.*)?$/;

// The files the previous build's manifest names, and the chunks of that build, stay one more generation: a page opened
// before this build still loads them. Anything older goes.
const MANIFEST = join(OUT, "manifest.json");
const previous = existsSync(MANIFEST)
  ? new Set<string>((JSON.parse(readFileSync(MANIFEST, "utf8")) as { files: string[] }).files ?? [])
  : new Set<string>();
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f !== "manifest.json" && !previous.has(f)) rmSync(join(OUT, f));
const built = await Bun.build({
  entrypoints: [join(ROOT, "web", "app", "main.tsx")],
  outdir: OUT,
  target: "browser",
  format: "esm",
  splitting: true,
  minify: true,
  naming: { entry: "[name]-[hash].[ext]", chunk: "chunk-[hash].[ext]", asset: "[name]-[hash].[ext]" },
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "react19",
      setup(b) {
        b.onResolve({ filter: REACT }, (a) => ({
          path: Bun.resolveSync(
            a.path.replace(REACT, (_, dom = "", rest = "") => `react${dom}19${rest}`),
            ROOT,
          ),
        }));
      },
    },
  ],
});
if (!built.success) {
  for (const l of built.logs) console.error(l);
  process.exit(1);
}

const astryx = readFileSync(join(ROOT, "node_modules", "@astryxdesign", "core", "dist", "astryx.css"));
const astryxName = `astryx-${Bun.hash(astryx).toString(36)}.css`;
copyFileSync(join(ROOT, "node_modules", "@astryxdesign", "core", "dist", "astryx.css"), join(OUT, astryxName));

const files = built.outputs.map((o) => o.path.slice(OUT.length + 1));
const js = files.find((f) => /^main-[\w]+\.js$/.test(f));
const css = files.find((f) => /^main-[\w]+\.css$/.test(f));
if (!js || !css) throw new Error(`build:app: no main js/css in ${files.join(" ")}`);
// One React in the tree: the bundle holds react19's version string and never the repository's own React's.
const version = (pkg: string): string =>
  (JSON.parse(readFileSync(join(ROOT, "node_modules", pkg, "package.json"), "utf8")) as { version: string }).version;
const bundle = files
  .filter((f) => f.endsWith(".js"))
  .map((f) => readFileSync(join(OUT, f), "utf8"))
  .join("\n");
if (!bundle.includes(`"${version("react19")}"`) || bundle.includes(`"${version("react")}"`))
  throw new Error(`build:app: the bundle must hold React ${version("react19")} only`);
const manifest = { js: `/app/${js}`, css: [`/app/${astryxName}`, `/app/${css}`], files: [...files, astryxName] };
writeFileSync(`${MANIFEST}.tmp`, `${JSON.stringify(manifest)}\n`);
renameSync(`${MANIFEST}.tmp`, MANIFEST);

const kb = (n: number): string => `${(n / 1024).toFixed(1)} KB`;
let raw = 0;
let gz = 0;
for (const f of readdirSync(OUT)) {
  const body = readFileSync(join(OUT, f));
  raw += body.length;
  gz += Bun.gzipSync(body).length;
  console.log(`${f.padEnd(28)} ${kb(body.length).padStart(10)} ${kb(Bun.gzipSync(body).length).padStart(10)} gz`);
}
console.log(`APP_BUILT total ${kb(raw)} (${kb(gz)} gz)`);
