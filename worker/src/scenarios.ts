// New conversation scenarios from Haiku: one from the Learner's own topic, or
// a few suggestions based on their Targets and earlier conversations.
import {
  catalogueItem,
  readScenarios,
  scenariosSchema,
  type Catalogue,
  type OwnScenario,
  type ScenarioLibrary,
  type Scenarios,
  type Targets,
} from "@pronunciation-trainer/core";
import { LlmError, type Llm } from "./llm";

/** The versioned scenario prompt from the skill module. */
export interface ScenarioPrompt {
  version: number;
  model: string;
  system: string;
  /** What each field holds. */
  fields: string[];
  topic: string[];
  suggestions: string[];
}

/** Titles listed to keep suggestions fresh; the latest ones matter most. */
const MAX_LISTED = 80;

interface Common {
  llm: Llm;
  prompt: ScenarioPrompt;
  newId: () => string;
  now: Date;
  signal: AbortSignal;
}

export async function scenarioFromTopic(input: Common & { topic: string }): Promise<OwnScenario> {
  const { topic } = input;
  const [scenario] = await write(input, "topic", [`The learner's topic: """${topic}"""`]);
  return { ...scenario!, topic };
}

export function suggestScenarios(
  input: Common & { count: number; library: ScenarioLibrary; builtIn: Scenarios; catalogue: Catalogue; targets: Targets },
): Promise<OwnScenario[]> {
  const { count, library, builtIn, catalogue, targets } = input;
  const existing = [...builtIn.scenarios, ...library.scenarios].map((s) => s.title);
  const sounds = targets.active.map(({ code }) => {
    const item = catalogueItem(catalogue, code);
    const words = [...item.minimalPairs.map((p) => p.a.word), ...item.examples.filter((e) => !e.counterExample).map((e) => e.text)];
    return `${item.title}${words.length > 0 ? ` (e.g. ${words.slice(0, 4).join(", ")})` : ""}`;
  });
  const talks = library.talks.slice(-10).map((t) => t.title);
  return write(
    input,
    "suggestions",
    [
      `How many: ${count}`,
      `Titles there are already: ${existing.slice(-MAX_LISTED).join("; ")}`,
      `Latest conversations, newest last: ${talks.join("; ") || "none yet"}`,
      `Current pronunciation targets: ${sounds.join("; ") || "none yet"}`,
    ],
    existing,
  );
}

/** Asks for scenarios; at least one usable, or an LlmError. */
async function write(input: Common, kind: "topic" | "suggestions", facts: string[], taken: string[] = []): Promise<OwnScenario[]> {
  const { llm, prompt, newId, now, signal } = input;
  const answer = await llm.json({
    purpose: "scenarios",
    model: prompt.model,
    system: prompt.system,
    prompt: [
      ...prompt[kind].map((line) => `- ${line}`),
      "",
      "Each scenario has:",
      ...prompt.fields.map((line) => `- ${line}`),
      "",
      ...facts,
    ].join("\n"),
    schema: scenariosSchema(),
    maxTokens: 2500,
    signal,
  });
  const written = readScenarios(answer, taken);
  if (written.length === 0) throw new LlmError("unusable", "no usable scenario");
  return written.map((s) => ({
    ...s,
    id: newId(),
    origin: kind === "topic" ? "topic" : "suggestion",
    topic: null,
    createdAt: now.toISOString(),
    promptVersion: prompt.version,
    model: prompt.model,
    removed: false,
  }));
}
