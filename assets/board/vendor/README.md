# assets/board/vendor

Third-party files the board serves as they are, from its own origin (no CDN). Not edited by hand.

| File | Package | Version | License | sha256 |
|---|---|---|---|---|
| `mermaid.min.js` | [mermaid](https://www.npmjs.com/package/mermaid) `dist/mermaid.min.js` | 12.4.1 | MIT (`mermaid.LICENSE`) | `9b5293fd4b93ee841010d1089147c585d2a29a7f9605070d2a0d8d3c32f90820` |

`mermaid.min.js` draws the ```` ```mermaid ```` blocks of the 문서 tab. The board sends it only to a document page that has
one, gzipped, under `/vendor/mermaid.min.js?v=<hash of the file>` (src/board-static.ts); `assets/board/doc-mermaid.js`
starts it.

To update: take `dist/mermaid.min.js` and `LICENSE` from `npm pack mermaid@<version>`, replace the two files here, and
fix the version and `sha256sum mermaid.min.js` in the table above.
