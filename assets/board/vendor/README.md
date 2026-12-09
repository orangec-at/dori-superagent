# assets/board/vendor

Third-party files the board serves as they are, from its own origin (no CDN). Not edited by hand.

| File | Package | Version | License | sha256 |
|---|---|---|---|---|
| `mermaid.min.js` | [mermaid](https://www.npmjs.com/package/mermaid) `dist/mermaid.min.js` | 12.4.1 | MIT (`mermaid.LICENSE`) | `9b5293fd4b93ee841010d1089147c585d2a29a7f9605070d2a0d8d3c32f90820` |
| `openui-bundle.min.js` | [@openuidev/browser-bundle](https://www.npmjs.com/package/@openuidev/browser-bundle) `dist/openui-bundle.min.js` | 0.2.4 | MIT (`openui.LICENSE`) | `dc8e5b21473ed0666df7b94b0f6e8d3e227c57a3b48eaf356af610771bc626d2` |
| `openui-styles.css` | [@openuidev/browser-bundle](https://www.npmjs.com/package/@openuidev/browser-bundle) `dist/openui-styles.css` | 0.2.4 | MIT (`openui.LICENSE`) | `cf8b366371332394ca5975748eba94cf7b8281565aba2e62ba27106055aeeb1c` |

`mermaid.min.js` draws the ```` ```mermaid ```` blocks of the 문서 tab. The board sends it only to a document page that has
one, gzipped, under `/vendor/mermaid.min.js?v=<hash of the file>` (src/board-static.ts); `assets/board/doc-mermaid.js`
starts it.

`openui-bundle.min.js` and `openui-styles.css` draw the ```` ```openui ```` blocks (OpenUI Lang) of the 문서 tab, each in a
sandboxed frame of its own, `/docs/oui/<id>/<n>` (src/doc-frame.ts), under a CSP with no network; they are fetched only
by such a frame, gzipped, under `?v=<hash of both files>`; `assets/board/doc-openui.js` starts them. Bot-facing syntax:
`docs/openui-docs.md`.

To update OpenUI: do **not** `npm install` it (its `@openuidev/lang-core` dependency runs a telemetry postinstall).
`curl` the tarball `https://registry.npmjs.org/@openuidev/browser-bundle/-/browser-bundle-<version>.tgz`, check that
`sha512-$(openssl dgst -sha512 -binary <tgz> | base64 -w0)` equals the registry's `dist.integrity`, take `dist/` two files
and `LICENSE` (as `openui.LICENSE`), and fix the table above and `docs/openui-docs.md` from the new bundle's prompt.
(0.2.4 tarball sha256: `313c3714f16703251c2c99f50a49acba6c3da32e8428af0c18972c72af3c8027`.)

To update mermaid: take `dist/mermaid.min.js` and `LICENSE` from `npm pack mermaid@<version>`, replace the two files here, and
fix the version and `sha256sum mermaid.min.js` in the table above.
