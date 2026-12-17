import type { Tab } from "./board-list-html.ts";
import { TAB_LABELS } from "./board-tab-labels.ts";

/** The tabs a phone's bar always shows; the open tab takes the fourth place when it is another. */
const SHORT: readonly Tab[] = ["work", "asks", "mission", "docs"];

/**
 * The two tab bars CSS picks from: every tab in TAB_LABELS order (a column on wide screens, wrapped rows on a tablet),
 * and the phone's bar of four tabs with 더보기 opening the rest as a grid. `link` draws one tab with its count.
 */
export function tabBars(open: Tab, link: (t: Tab) => string): string {
  const order = Object.keys(TAB_LABELS) as Tab[];
  const front = SHORT.includes(open) ? SHORT : [...SHORT.slice(0, 3), open];
  const more = order.filter((t) => !front.includes(t)).map(link);
  return `<nav class="tabs full">${order.map(link).join("")}</nav><nav class="tabs short" aria-label="탭">${front.map(link).join("")}<details class="tmore"><summary class="tab">더보기 ▾</summary><div class="tgrid">${more.join("")}</div></details></nav>`;
}
