import type { RangeView } from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult } from "../api";

const readRange = ({ range }: Record<string, unknown>): RangeView | null => {
  const view = range as RangeView | null | undefined;
  return Array.isArray(view?.focus) && Array.isArray(view.conversation) && typeof view.pace === "number" ? view : null;
};

/** The Range Pace and the Focus Items as they stand now. */
export function loadRange(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<RangeView>> {
  return callApi(apiUrl, "GET", "range", undefined, readRange, fetchFn);
}

export function setPace(apiUrl: string, pace: number, fetchFn?: typeof fetch): Promise<ApiResult<RangeView>> {
  return postJson(apiUrl, "range/pace", { pace }, readRange, fetchFn);
}

export function takeExtra(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<RangeView>> {
  return postJson(apiUrl, "range/pace", { extra: true }, readRange, fetchFn);
}

export function swapItem(apiUrl: string, code: string, fetchFn?: typeof fetch): Promise<ApiResult<RangeView>> {
  return postJson(apiUrl, "range/swap", { code }, readRange, fetchFn);
}

/** Notes that the Learner has finished a new item's card. */
export function markIntroduced(apiUrl: string, code: string, fetchFn?: typeof fetch): Promise<ApiResult<RangeView>> {
  return postJson(apiUrl, "range/introduced", { code }, readRange, fetchFn);
}
