import type { AttemptSubmission, AzureUsage } from "@pronunciation-trainer/core";
import { postJson, type ApiProblem } from "./api";

export type SaveResult =
  /** Stored; usage is null if the server could not update its totals. */
  | { kind: "saved"; azureUsage: AzureUsage | null }
  /** e.g. storage_not_configured, daily_limit, storage_unavailable. */
  | ApiProblem;

/**
 * Sends one scored Attempt to the Worker, which stores it in the data repo.
 * Only scores and the transcript go: the audio never leaves the device except
 * to Azure.
 */
export function saveAttempt(apiUrl: string, attempt: AttemptSubmission, fetchFn?: typeof fetch): Promise<SaveResult> {
  return saveAttempts(apiUrl, { attempts: [attempt] }, fetchFn);
}

/** Sends scored Attempts together. With a `batchId` it is safe to send them again: the server stores a batch once. */
export async function saveAttempts(
  apiUrl: string,
  batch: { attempts: AttemptSubmission[]; batchId?: string },
  fetchFn?: typeof fetch,
): Promise<SaveResult> {
  const result = await postJson(apiUrl, "attempts", batch, (fields) => ({ azureUsage: isAzureUsage(fields.azureUsage) ? fields.azureUsage : null }), fetchFn);
  return result.kind === "ok" ? { kind: "saved", ...result.body } : result;
}

export function isAzureUsage(value: unknown): value is AzureUsage {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.month === "string" && typeof v.seconds === "number" && typeof v.limitSeconds === "number";
}

/** Share of the monthly allowance used, from 0 to 1. */
export function usageShare(usage: AzureUsage): number {
  return usage.limitSeconds > 0 ? Math.min(1, usage.seconds / usage.limitSeconds) : 1;
}
