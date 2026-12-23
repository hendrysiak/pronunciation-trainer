// The Learner's own scenarios: written by Claude from a topic the Learner
// typed, or suggested by Claude, and which scenarios they have talked through.
import type { Scenario, ScenarioArea, ScenarioText } from "./content/scenarios";
import { InvalidSubmission } from "./records";
import { SCHEMA_VERSION } from "./session";

/** Claude writes no difficult talks of its own: pressure comes when the Learner wants it. */
const WRITTEN_AREAS = ["work", "everyday"] as const satisfies readonly ScenarioArea[];

/** Characters; well above what the prompt asks for. The opening is also a partner line. */
export const SCENARIO_TEXT_LIMITS = { title: 80, brief: 300, partner: 800, opening: 400 } as const satisfies Record<keyof ScenarioText, number>;
export const MAX_TOPIC_LENGTH = 500;
/** Suggestions waiting to be tried; Claude writes more when there are fewer. */
export const OPEN_SUGGESTIONS = 3;
/** Talks remembered: enough to know what was done, small enough for one file. */
const MAX_TALKS = 200;

export type ScenarioOrigin = "topic" | "suggestion";

/** A scenario Claude wrote for this Learner. */
export interface OwnScenario extends Scenario {
  origin: ScenarioOrigin;
  /** What the Learner typed; null for a suggestion. */
  topic: string | null;
  createdAt: string;
  promptVersion: number;
  model: string;
  /** Hidden by the Learner; kept so it is not suggested again. */
  removed: boolean;
}

/** One conversation held. */
export interface Talk {
  /** The app's id for the conversation, so one sent again counts once. */
  id: string;
  scenarioId: string;
  title: string;
  at: string;
}

/** One document in the data repo. */
export interface ScenarioLibrary {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** Oldest first. */
  scenarios: OwnScenario[];
  /** Oldest first, the latest MAX_TALKS. */
  talks: Talk[];
}

/** What the app shows. */
export interface ScenarioLibraryView {
  /** Not removed, newest first. */
  scenarios: OwnScenario[];
  /** Conversations held, by scenario id (built-in ones too). */
  talkCounts: Record<string, number>;
  /** How many suggestions to ask for now. */
  suggestionsDue: number;
}

export function emptyLibrary(learnerId: string): ScenarioLibrary {
  return { learnerId, schemaVersion: SCHEMA_VERSION, scenarios: [], talks: [] };
}

export function libraryView(library: ScenarioLibrary): ScenarioLibraryView {
  const talkCounts: Record<string, number> = {};
  for (const { scenarioId } of library.talks) talkCounts[scenarioId] = (talkCounts[scenarioId] ?? 0) + 1;
  return {
    scenarios: library.scenarios.filter((s) => !s.removed).reverse(),
    talkCounts,
    suggestionsDue: suggestionsDue(library),
  };
}

/** Suggestions missing to have OPEN_SUGGESTIONS that are neither tried nor removed. */
export function suggestionsDue(library: ScenarioLibrary): number {
  const tried = new Set(library.talks.map((t) => t.scenarioId));
  const open = library.scenarios.filter((s) => s.origin === "suggestion" && !s.removed && !tried.has(s.id)).length;
  return Math.max(0, OPEN_SUGGESTIONS - open);
}

/** Adds scenarios; suggestions only as many as are due, as another device may have added some meanwhile. Pure. */
export function addScenarios(library: ScenarioLibrary, scenarios: readonly OwnScenario[]): ScenarioLibrary {
  let due = suggestionsDue(library);
  const added = scenarios.filter((s) => s.origin === "topic" || due-- > 0);
  return added.length === 0 ? library : { ...library, scenarios: [...library.scenarios, ...added] };
}

export function addTalk(library: ScenarioLibrary, talk: Talk): ScenarioLibrary {
  if (library.talks.some((t) => t.id === talk.id)) return library;
  return { ...library, talks: [...library.talks, talk].slice(-MAX_TALKS) };
}

export function removeScenario(library: ScenarioLibrary, id: string): ScenarioLibrary {
  return { ...library, scenarios: library.scenarios.map((s) => (s.id === id ? { ...s, removed: true } : s)) };
}

/** Reads a stored library; null if it is not one, so the caller never writes over it. */
export function parseLibrary(value: unknown): ScenarioLibrary | null {
  if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION || typeof value.learnerId !== "string") return null;
  if (!Array.isArray(value.scenarios) || !Array.isArray(value.talks)) return null;
  const strings = (v: unknown, keys: string[]) => isRecord(v) && keys.every((k) => typeof v[k] === "string");
  const scenarios = value.scenarios.every(
    (s: unknown) =>
      strings(s, ["id", "area", "title", "brief", "partner", "opening", "origin", "createdAt", "model"]) &&
      typeof (s as OwnScenario).removed === "boolean",
  );
  if (!scenarios || !value.talks.every((t: unknown) => strings(t, ["id", "scenarioId", "title", "at"]))) return null;
  return value as unknown as ScenarioLibrary;
}

/** Body of `POST /scenarios`: `{ topic }`. Throws InvalidSubmission. */
export function parseTopic(body: unknown): string {
  const topic = isRecord(body) && Object.keys(body).length === 1 ? body.topic : undefined;
  if (typeof topic !== "string" || topic.trim() === "" || topic.length > MAX_TOPIC_LENGTH) {
    throw new InvalidSubmission("topic", `must be text of at most ${MAX_TOPIC_LENGTH} characters`);
  }
  return topic.trim();
}

/** The JSON schema of the scenarios Claude writes. */
export function scenariosSchema(): Record<string, unknown> {
  const keys = ["area", "title", "brief", "partner", "opening"];
  return {
    type: "object",
    additionalProperties: false,
    required: ["scenarios"],
    properties: {
      scenarios: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: keys,
          properties: Object.fromEntries(keys.map((k) => [k, k === "area" ? { type: "string", enum: [...WRITTEN_AREAS] } : { type: "string" }])),
        },
      },
    },
  };
}

/** The usable scenarios in Claude's answer: complete, within the limits, and with a title not in `taken` or used twice. */
export function readScenarios(answer: unknown, taken: readonly string[] = []): Omit<Scenario, "id">[] {
  if (!isRecord(answer) || !Array.isArray(answer.scenarios)) return [];
  const key = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const seen = new Set(taken.map(key));
  return answer.scenarios.flatMap((s: unknown) => {
    if (!isRecord(s)) return [];
    const area = WRITTEN_AREAS.find((a) => a === s.area);
    const text = (k: keyof ScenarioText) => (typeof s[k] === "string" && s[k].length <= SCENARIO_TEXT_LIMITS[k] ? s[k].trim() : "");
    const scenario = { title: text("title"), brief: text("brief"), partner: text("partner"), opening: text("opening") };
    if (!area || Object.values(scenario).includes("") || seen.has(key(scenario.title))) return [];
    seen.add(key(scenario.title));
    return [{ area, ...scenario }];
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
