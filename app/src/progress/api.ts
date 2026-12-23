import { callApi, postJson, type ApiResult } from "../api";

const readDays = ({ days }: Record<string, unknown>) => (Array.isArray(days) && days.every((d) => typeof d === "string") ? (days as string[]) : null);

/** The days that count for the streak. */
export function loadPracticeDays(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<string[]>> {
  return callApi(apiUrl, "GET", "practice-days", undefined, readDays, fetchFn);
}

/** Says that a day counts. Safe to resend: the server keeps each day once. */
export function submitPracticeDay(apiUrl: string, day: string, fetchFn?: typeof fetch): Promise<ApiResult<string[]>> {
  return postJson(apiUrl, "practice-days", { day }, readDays, fetchFn);
}
