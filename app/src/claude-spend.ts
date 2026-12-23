import { CLAUDE_PURPOSES, type ClaudeSpend } from "@pronunciation-trainer/core";
import { callApi, type ApiResult } from "./api";

/** What Claude has cost this month, from `GET /claude/spend`. */
export function loadClaudeSpend(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<ClaudeSpend>> {
  return callApi(apiUrl, "GET", "claude/spend", undefined, readSpend, fetchFn);
}

function readSpend(fields: Record<string, unknown>): ClaudeSpend | null {
  const { month, usd, since, purposes } = fields as Partial<ClaudeSpend>;
  if (typeof month !== "string" || typeof usd !== "number" || (since !== null && typeof since !== "string")) return null;
  if (!CLAUDE_PURPOSES.every((p) => typeof purposes?.[p]?.usd === "number" && typeof purposes[p].calls === "number")) return null;
  return { month, usd, since, purposes: purposes! };
}
