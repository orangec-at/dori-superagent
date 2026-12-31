export type Area = { key: string; label: string };
export type Filed = { areas?: string[]; project?: string };

/**
 * The 문서 list as the area kept on this device (`saved`) leaves it. `area` is null (전체) for one the board does not have,
 * and `chips` false where no document has an area: every chip but 전체 would be empty there.
 */
export function filterDocs<T extends Filed>(
  list: T[],
  areas: Area[],
  saved: string | null,
): { chips: boolean; area: string | null; shown: T[] } {
  const chips = list.some((d) => d.areas);
  const area = chips && areas.some((a) => a.key === saved) ? saved : null;
  return { chips, area, shown: area ? list.filter((d) => d.areas?.includes(area)) : list };
}

/** What a row says after its date: its areas' names, or its project while it has none. */
export const filedAs = (areas: Area[], d: Filed): string | undefined =>
  d.areas
    ? areas
        .filter((a) => d.areas?.includes(a.key))
        .map((a) => a.label)
        .join(", ")
    : d.project;
