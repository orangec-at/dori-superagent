import { esc } from "./board-thread-html.ts";
import type { Graph, GraphNode } from "./vault-graph.ts";

const W = 1000;
const LABEL_MAX = 16;
const NOTE_LABELS = 30;

const cut = (s: string): string => (s.length > LABEL_MAX ? `${s.slice(0, LABEL_MAX - 1)}…` : s);
const xy = (n: GraphNode): [string, string] => [(n.x * W).toFixed(1), (n.y * W).toFixed(1)];

/**
 * A graph as one SVG drawn on the server (the board's script policy allows no inline script, and no library is
 * needed): every point a link (`hrefOf(key)`), its name in a title for a long press or hover, the bigger ones labelled.
 * `folders`: the folder map (point size by notes, line width by links); else a note graph (the middle note marked).
 */
export function graphSvg(g: Graph, folders: boolean, open: string | null, hrefOf: (key: string) => string): string {
  const max = Math.max(1, ...g.nodes.map((n) => n.size));
  const maxW = Math.max(1, ...g.edges.map((e) => e.w));
  const r = (n: GraphNode): number =>
    folders ? 7 + 36 * Math.sqrt(n.size / max) : n.ring === 0 ? 16 : 4 + 7 * Math.sqrt(Math.min(n.size, 60) / 60);
  const line = (a: GraphNode, b: GraphNode, width: number, cls: string): string => {
    const [x1, y1] = xy(a);
    const [x2, y2] = xy(b);
    return `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${width.toFixed(2)}"/>`;
  };
  const tree = g.tree.map((e) => line(g.nodes[e.a]!, g.nodes[e.b]!, 1.5, "vt")).join("");
  const edges = g.edges
    .map((e) => line(g.nodes[e.a]!, g.nodes[e.b]!, folders ? 1 + 9 * Math.sqrt(e.w / maxW) : 1, "ve"))
    .join("");
  const labelled = new Set(
    folders
      ? g.nodes.filter((n) => !n.key.includes("/") || n.size >= max / 60 || n.key === open).map((n) => n.key)
      : [...g.nodes]
          .filter((n) => n.ring < 2)
          .sort((a, b) => a.ring - b.ring || b.size - a.size)
          .slice(0, NOTE_LABELS)
          .map((n) => n.key),
  );
  const drawn = [...g.nodes].sort((a, b) => b.ring - a.ring);
  // The names go on top of every point, so a later point never covers an earlier one's name.
  const labels = drawn
    .filter((n) => labelled.has(n.key))
    .map((n) => {
      const big = folders ? !n.key.includes("/") : n.ring === 0;
      const y = (n.y * W + r(n) + (big ? 26 : 20)).toFixed(1);
      return `<text x="${xy(n)[0]}" y="${y}" class="${big ? "vl b" : "vl"}">${esc(cut(n.label))}</text>`;
    })
    .join("");
  const points = drawn
    .map((n) => {
      const [x, y] = xy(n);
      const on = n.key === open;
      const name = folders ? `${n.key || "(최상위)"} · 노트 ${n.size}` : `${n.label} · 링크 ${n.size}`;
      return (
        `<a href="${esc(hrefOf(n.key))}"${on ? ' aria-current="true"' : ""}><title>${esc(name)}</title>` +
        `<circle class="vh" cx="${x}" cy="${y}" r="${Math.max(r(n), 26).toFixed(1)}"/>` +
        `<circle class="vn r${n.ring}${on ? " on" : ""}" cx="${x}" cy="${y}" r="${r(n).toFixed(1)}" fill="hsl(${n.hue} 55% 58%)"/></a>`
      );
    })
    .join("");
  const what = folders ? `폴더 지도, 점 ${g.nodes.length}개` : `노트 그래프, 점 ${g.nodes.length}개`;
  return `<svg class="vsv" viewBox="0 0 ${W} ${W}" role="img" aria-label="${what}">${tree}${edges}${points}${labels}</svg>`;
}
