import { ConfigError, readConfig } from "./hooks.ts";

/** `merge` in `$DORI_HOME/config.json`. Repos are owner/repo, compared without case as GitHub does. */
export type MergeRules = {
  /** Repos whose PRs may merge with no checks at all. */
  readonly allowNoChecks: readonly string[];
  /** Repos whose PRs merge only with a person's approval message (merge-approval.ts). */
  readonly requireApproval: readonly string[];
  /** Discord user ids whose message counts as that approval. */
  readonly approvers: readonly string[];
};

export function loadMergeRules(root: string): MergeRules {
  const config = readConfig(root) ?? {};
  const merge: unknown = "merge" in config ? config.merge : {};
  if (typeof merge !== "object" || merge === null || Array.isArray(merge))
    throw new ConfigError("config.json: merge must be an object");
  const list = (key: keyof MergeRules, what: string, shape: RegExp): readonly string[] => {
    const value: unknown = Reflect.get(merge, key);
    if (value === undefined) return [];
    if (!Array.isArray(value) || !value.every((v) => typeof v === "string" && shape.test(v)))
      throw new ConfigError(`config.json: merge.${key} must be an array of strings (${what})`);
    return value.map((v: string) => v.toLowerCase());
  };
  return {
    allowNoChecks: list("allowNoChecks", "owner/repo", /^/),
    // A URL or a bare name here would match no PR and leave the repo open without a word, so the shape is checked.
    requireApproval: list("requireApproval", "owner/repo", /^[\w.-]+\/[\w.-]+$/),
    approvers: list("approvers", "Discord user ids", /^\d+$/),
  };
}
