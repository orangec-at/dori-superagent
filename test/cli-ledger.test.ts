import { afterAll, expect, spyOn, test } from "bun:test";
import { main } from "../src/cli.ts";
import { dayOf } from "../src/ledger.ts";
import { Refusal } from "../src/refusal.ts";
import { setup } from "./harness-setup.ts";

const said: string[] = [];
const log = spyOn(console, "log").mockImplementation((...a: unknown[]) => void said.push(a.join(" ")));
afterAll(() => log.mockRestore());

test("dori ledger add, set and list: --at is a past KST minute of today, a stale or bad --rev and a second --link are refused", async () => {
  const { d } = setup();
  const today = dayOf(new Date(d.now()).toISOString());
  const id = `${today.slice(5).replace("-", "")}-01`;
  said.length = 0;
  expect(await main(["ledger", "add", "늦은", "밤", "말", "--at", "00:00", "--to", "lead 직접"], d)).toBe(0);
  expect(await main(["ledger", "set", id, "--rev", "1", "--status", "진행 중"], d)).toBe(0);
  expect(said).toEqual([`LEDGER ${id} rev=1`, `LEDGER ${id} rev=2`]);
  await expect(main(["ledger", "set", id, "--rev", "1", "--status", "끝"], d)).rejects.toThrow(Refusal);
  await expect(main(["ledger", "set", id, "--rev", "x", "--status", "끝"], d)).rejects.toThrow(Refusal);
  await expect(
    main(["ledger", "set", id, "--link", "https://a.example", "--link", "https://b.example"], d),
  ).rejects.toThrow(Refusal);
  await expect(main(["ledger", "add", "x", "--at", "24:00"], d)).rejects.toThrow(Refusal);
  await expect(main(["ledger", "nope"], d)).rejects.toThrow(Refusal);
  const later = new Date(d.now() + 9 * 3_600_000 + 60_000).toISOString().slice(11, 16);
  if (later > "00:00") await expect(main(["ledger", "add", "미래", "--at", later], d)).rejects.toThrow(Refusal);
  said.length = 0;
  expect(await main(["ledger", "list"], d)).toBe(0);
  expect(said).toEqual([`${id} rev=2 ${today.slice(5)} 00:00 [진행 중] 늦은 밤 말 -> lead 직접`]);
});
