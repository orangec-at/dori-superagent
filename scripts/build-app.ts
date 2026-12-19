/**
 * Builds the /app shell (web/app/main.tsx) into assets/board/app with React 19 while the rest of the repository stays on
 * React 18 (docs/design/board-app.md 2.5): every `react`, `react-dom` and subpath import in the bundle, Astryx's and
 * react-dom's own included, resolves to the `react19` / `react-dom19` aliases, so one React is in the tree. Astryx's
 * stylesheet is copied as published (bun's CSS bundler drops its @property rules). Every file name carries a hash and
 * manifest.json names the entry and stylesheets the shell page links.
 */
import { copyFileSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const OUT = join(ROOT, "assets", "board", "app");
const REACT = /^react(-dom)?(\/.*)?$/;

// The build goes to a fresh directory that replaces the old one only when it succeeded: the output is the source's
// alone, so a rebuild of committed sources reproduces the committed files (CI checks that).
const TMP = `${OUT}.tmp`;
rmSync(TMP, { recursive: true, force: true });
const built = await Bun.build({
  entrypoints: [join(ROOT, "web", "app", "main.tsx")],
  outdir: TMP,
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
copyFileSync(join(ROOT, "node_modules", "@astryxdesign", "core", "dist", "astryx.css"), join(TMP, astryxName));

const files = built.outputs.map((o) => o.path.slice(TMP.length + 1));
const js = files.find((f) => /^main-[\w]+\.js$/.test(f));
const css = files.find((f) => /^main-[\w]+\.css$/.test(f));
if (!js || !css) throw new Error(`build:app: no main js/css in ${files.join(" ")}`);
// One React in the tree: the bundle holds react19's version string and never the repository's own React's.
const version = (pkg: string): string =>
  (JSON.parse(readFileSync(join(ROOT, "node_modules", pkg, "package.json"), "utf8")) as { version: string }).version;
const bundle = files
  .filter((f) => f.endsWith(".js"))
  .map((f) => readFileSync(join(TMP, f), "utf8"))
  .join("\n");
if (!bundle.includes(`"${version("react19")}"`) || bundle.includes(`"${version("react")}"`))
  throw new Error(`build:app: the bundle must hold React ${version("react19")} only`);
const manifest = { js: `/app/${js}`, css: [`/app/${astryxName}`, `/app/${css}`] };
writeFileSync(join(TMP, "manifest.json"), `${JSON.stringify(manifest)}\n`);
rmSync(OUT, { recursive: true, force: true });
renameSync(TMP, OUT);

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
