import { expect, test } from "bun:test";
import { kstStamp, quotaHtml, type QuotaAccount } from "../src/board-quotas.ts";

const rows: QuotaAccount[] = [
  {
    id: "default",
    name: "bok-ultra",
    windows: [{ label: "7d", used: 69, resetsAt: "2026-12-19T10:00:00.000Z" }],
  },
  { id: "grok", name: "Grok", windows: [], note: "사용량 API 없음" },
];

test("quota panel carries the used percent, the KST reset, and a details toggle", () => {
  const html = quotaHtml(rows);
  expect(html.includes("<details")).toBe(true);
  expect(html.includes('data-used="69"')).toBe(true);
  expect(html.includes(kstStamp("2026-12-19T10:00:00.000Z"))).toBe(true);
  expect(kstStamp("2026-12-19T10:00:00.000Z")).toBe("12-19 19:00");
});
