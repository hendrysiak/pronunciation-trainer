import { openingCodes, type BehaviourId, type Opening, type OwnScenario, type PartnerAnswer, type Scenario, type ScenarioLibraryView, type ScenarioText, type Turn } from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult } from "../api";

/** A built-in scenario, or one Claude wrote for the Learner. */
export type AnyScenario = Scenario | OwnScenario;

export function isOwn(scenario: AnyScenario): scenario is OwnScenario {
  return "origin" in scenario;
}

/** Sent only when there are any, so a plain conversation asks as before. */
const carrying = (focusItems: string[]) => (focusItems.length > 0 ? { focusItems } : {});

/** How a conversation is held, besides its scenario. */
export interface TalkSetup {
  /** What the partner makes room for. */
  openings: readonly Opening[];
  /** How the partner makes it harder; null in an ordinary conversation. */
  behaviour: BehaviourId | null;
  /** The partner never ends it by themselves. */
  keepGoing?: boolean;
}

/**
 * Asks for the partner's answer; `history` ends with what the Learner just
 * said, `interrupted` says that the partner cut them off.
 */
export function nextLine(apiUrl: string, scenario: AnyScenario | ScenarioText, history: Turn[], setup: TalkSetup & { interrupted: boolean }, fetchFn?: typeof fetch): Promise<ApiResult<PartnerAnswer>> {
  const { title, brief, partner, opening } = scenario;
  // The server knows only the built-in scenarios by their id.
  const which = "area" in scenario && !isOwn(scenario) ? { scenarioId: scenario.id } : { scenario: { title, brief, partner, opening } };
  const { openings, behaviour, interrupted, keepGoing = false } = setup;
  const harder = { ...(behaviour === null ? {} : { behaviour }), ...(interrupted ? { interrupted } : {}) };
  return postJson(
    apiUrl,
    "conversation/turn",
    { ...which, history, ...openingCodes(openings), ...harder, ...(keepGoing ? { keepGoing } : {}) },
    ({ line, said, ended }) => (typeof line === "string" ? { line, said: typeof said === "string" ? said : null, ended: ended === true } : null),
    fetchFn,
  );
}

const readLibrary = (fields: Record<string, unknown>): ScenarioLibraryView | null =>
  Array.isArray(fields.scenarios) && typeof fields.talkCounts === "object" && typeof fields.suggestionsDue === "number"
    ? (fields as unknown as ScenarioLibraryView)
    : null;

/** The Learner's own scenarios and how often each one was talked through. */
export function loadLibrary(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<ScenarioLibraryView>> {
  return callApi(apiUrl, "GET", "scenarios", undefined, readLibrary, fetchFn);
}

/** Has Claude write the suggestions that are due. */
export function suggestScenarios(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<ScenarioLibraryView>> {
  return postJson(apiUrl, "scenarios/suggestions", {}, readLibrary, fetchFn);
}

/** Has Claude write a scenario from the Learner's topic. */
export function createScenario(apiUrl: string, topic: string, fetchFn?: typeof fetch): Promise<ApiResult<OwnScenario>> {
  return postJson(
    apiUrl,
    "scenarios",
    { topic },
    ({ scenario }) => (typeof (scenario as OwnScenario | undefined)?.opening === "string" ? (scenario as OwnScenario) : null),
    fetchFn,
  );
}

export function removeScenario(apiUrl: string, id: string, fetchFn?: typeof fetch): Promise<ApiResult<ScenarioLibraryView>> {
  return callApi(apiUrl, "PATCH", `scenarios/${id}`, { removed: true }, readLibrary, fetchFn);
}

/** Notes that the Learner talked through a scenario with these Focus Items; safe to send again. True when stored. */
export async function recordTalk(apiUrl: string, id: string, scenarioId: string, focusItems: string[], fetchFn?: typeof fetch): Promise<boolean> {
  return (await postJson(apiUrl, "scenarios/talks", { id, scenarioId, ...carrying(focusItems) }, () => true, fetchFn)).kind === "ok";
}
