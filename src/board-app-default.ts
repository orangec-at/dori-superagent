import { appHref, GROUPS, pathOf } from "../web/app/nav.ts";
import { SECURITY_HEADERS } from "./board-static.ts";

/**
 * Where a GET of `/` goes when board.json `appDefault` is on (docs/design/board-app.md 2.6 step 4): the same tab on the
 * /app, its query kept (the hash stays with the browser). Null keeps the old screen: `legacy=1`; an old form's answer
 * (`sent`, its sent/held/failed notice, which the /app does not show); and the idea and sheet editors (`?tab=ideas&d=`,
 * `?tab=sheets&s=`) the /app still opens there (3-7).
 */
function appDefaultTarget(p: URLSearchParams): string | null {
  if (p.get("legacy") === "1" || p.has("sent")) return null;
  const tab = p.get("tab");
  if ((tab === "ideas" && p.get("d")) || (tab === "sheets" && p.get("s"))) return null;
  const moved = appHref(`/?${p}`);
  if (moved) return moved;
  const group = GROUPS.find((g) => g.tabs.some(([k]) => k === tab));
  if (!group || !tab) return appHref("/");
  const item = tab === "docs" ? p.get("d") : null;
  const rest = new URLSearchParams(p);
  for (const k of ["tab", ...(tab === "docs" ? ["d"] : [])]) rest.delete(k);
  const q = rest.toString();
  return `${pathOf(group.key, tab, item)}${q ? `?${q}` : ""}`;
}

/**
 * The GET `/` and `/legacy` answer before the old screen: a temporary redirect nothing caches (SECURITY_HEADERS carry
 * no-store, never a 301), so turning `appDefault` off brings the old screen back at once. `/legacy` always opens it.
 */
export function appDefaultAnswer(url: URL, on: boolean): Response | null {
  const to =
    url.pathname === "/legacy" ? "/?legacy=1" : url.pathname === "/" && on ? appDefaultTarget(url.searchParams) : null;
  return to ? new Response(null, { status: 302, headers: { location: to, ...SECURITY_HEADERS } }) : null;
}
