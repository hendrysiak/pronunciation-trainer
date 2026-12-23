import type { AuditResponse, AuditsResponse, AuditView, ExternalResult, ProbeSkill, SettingsResponse, SpeakingSubmission } from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult } from "../api";
import { createTextQueue } from "../text-queue";

const readAudit = ({ audit }: Partial<AuditResponse>): AuditView | null => (typeof audit === "object" && audit !== null && typeof audit.parts === "object" ? audit : null);
const readAudits = (fields: Record<string, unknown>): AuditsResponse | null => (Array.isArray(fields.external) && typeof fields.next === "object" ? (fields as unknown as AuditsResponse) : null);

/** The audit in progress, when the next one is due, and the latest levels. */
export function loadAudits(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<AuditsResponse>> {
  return callApi(apiUrl, "GET", "audit", undefined, readAudits, fetchFn);
}

export function loadAudit(apiUrl: string, id: string, fetchFn?: typeof fetch): Promise<ApiResult<AuditView>> {
  return callApi(apiUrl, "GET", `audits/${id}`, undefined, readAudit, fetchFn);
}

/** Starts an audit, or goes on with the one in progress. */
export function startAudit(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<AuditView>> {
  return postJson(apiUrl, "audits", {}, readAudit, fetchFn);
}

/** Has Claude write set number `stage` of a probe; asked for again, it is the same set. */
export function askStage(apiUrl: string, id: string, skill: ProbeSkill, stage: number, fetchFn?: typeof fetch): Promise<ApiResult<AuditView>> {
  return postJson(apiUrl, `audits/${id}/probes`, { skill, stage }, readAudit, fetchFn);
}

export function sendAnswers(apiUrl: string, id: string, skill: ProbeSkill, stage: number, answers: (number | null)[], fetchFn?: typeof fetch): Promise<ApiResult<AuditView>> {
  return postJson(apiUrl, `audits/${id}/answers`, { skill, stage, answers }, readAudit, fetchFn);
}

export function sendWriting(apiUrl: string, id: string, text: string, fetchFn?: typeof fetch): Promise<ApiResult<AuditView>> {
  return postJson(apiUrl, `audits/${id}/writing`, { text }, readAudit, fetchFn);
}

export function makeReport(apiUrl: string, id: string, fetchFn?: typeof fetch): Promise<ApiResult<AuditView>> {
  return postJson(apiUrl, `audits/${id}/report`, {}, readAudit, fetchFn);
}

export function sendExternal(apiUrl: string, result: Omit<ExternalResult, "at">, fetchFn?: typeof fetch): Promise<ApiResult<Pick<AuditsResponse, "external" | "efSetDue">>> {
  return postJson(apiUrl, "audits/external", result, (fields) => (Array.isArray(fields.external) ? (fields as unknown as AuditsResponse) : null), fetchFn);
}

/** Takes over a promotion threshold. */
export function setThreshold(apiUrl: string, code: string, threshold: number, fetchFn?: typeof fetch): Promise<ApiResult<SettingsResponse["settings"]>> {
  return postJson(apiUrl, "thresholds", { code, threshold }, ({ settings }) => (typeof settings === "object" ? (settings as SettingsResponse["settings"]) : null), fetchFn);
}

/** A finished speaking task on its way to be scored. */
export interface RecordedTask extends SpeakingSubmission {
  /** The audit's id and the kind, so a task done again replaces the first try. */
  id: string;
  auditId: string;
}

export type AuditQueue = ReturnType<typeof createAuditQueue>;

/**
 * Speaking tasks waiting for their score, kept on this device: three minutes of
 * talking must not be lost because the server or Claude does not answer. So,
 * other than in the other queues, a failure never gives one up; only an audit
 * that no longer takes it does (409).
 */
export function createAuditQueue(apiUrl: string, options: { onChange?: (waiting: number) => void; storage?: Pick<Storage, "getItem" | "setItem"> | null; fetchFn?: typeof fetch } = {}) {
  const { fetchFn, ...rest } = options;
  return createTextQueue<RecordedTask, AuditView>({
    key: "audit-queue",
    isText: ({ lines, auditId }) => Array.isArray(lines) && typeof auditId === "string",
    async send({ auditId, kind, lines, pace, scores }) {
      const result = await postJson(apiUrl, `audits/${auditId}/speaking`, { kind, lines, pace, scores }, readAudit, fetchFn);
      if (result.kind !== "error") return result;
      if (result.status === 409 || result.status === 404) return { ...result, status: 400 };
      return result.status >= 500 ? { ...result, status: 503 } : result;
    },
    ...rest,
  });
}
