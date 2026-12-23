import type { RangeFeedback, RangeTextSubmission, RangeView } from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult } from "../api";

const readRange = ({ range }: Record<string, unknown>): RangeView | null => {
  const view = range as RangeView | null | undefined;
  return Array.isArray(view?.focus) && Array.isArray(view.acquired) && Array.isArray(view.conversation) && typeof view.pace === "number" ? { ...view, take: view.take ?? null } : null;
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

const readFeedback = ({ feedback }: Record<string, unknown>): RangeFeedback | null => {
  const f = feedback as RangeFeedback | null | undefined;
  return Array.isArray(f?.uses) && Array.isArray(f.tries) && Array.isArray(f.suggestions) ? { ...f, phrases: f.phrases ?? [] } : null;
};

/** Has Claude look for the Learner's phrases and structures in a finished conversation; with the same id it is counted once. */
export function analyseTalk(apiUrl: string, talk: RangeTextSubmission, fetchFn?: typeof fetch): Promise<ApiResult<RangeFeedback>> {
  return postJson(apiUrl, "range/analyse", talk, readFeedback, fetchFn);
}
