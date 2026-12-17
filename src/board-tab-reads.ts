import { readCoupas } from "./board-coupas.ts";
import type { View } from "./board-list-html.ts";
import { openingBody } from "./board-idea-body.ts";
import { readIdeas } from "./board-ideas.ts";
import { readPlan } from "./board-plan.ts";
import { ledgerView } from "./ledger-auto.ts";
import { sheetsView } from "./board-sheets.ts";
import { vaultView } from "./board-vault.ts";
import { docsView } from "./docs.ts";
import { readMachines } from "./machines-collect.ts";
import type { VaultSource } from "./vault-index.ts";

/** The 옵시디언 tab's inputs: the vault (null: none), the page's query, whether the viewer passed the reader checks. */
export type VaultRead = { source: VaultSource | null; params: URLSearchParams; allowed: boolean; now: number };

/** The DORI_HOME files a page load reads for the 쿠파스, 시트, 문서, 아이디어, 계획, 장부 and 머신 tabs, and the 옵시디언 index, each only when its own tab is open. */
export const tabReads = (home: string, view: View, vault: VaultRead) => ({
  coupas: view.tab === "coupas" ? readCoupas(home) : null,
  sheets: view.tab === "sheets" ? sheetsView(home, view.s ?? null) : null,
  docs: view.tab === "docs" ? docsView(home, view.p, view.d) : null,
  ideas:
    view.tab === "ideas"
      ? readIdeas(home).map((c) => (c.id === view.d ? { ...c, body: openingBody(home, c.id, c.note) } : c))
      : null,
  plan: view.tab === "plan" ? readPlan(home) : null,
  ledger: view.tab === "ledger" ? ledgerView(home) : null,
  vault: view.tab === "vault" ? vaultView(vault.source, vault.params, vault.allowed, vault.now) : null,
  machines: view.tab === "machines" ? readMachines(home) : null,
});
