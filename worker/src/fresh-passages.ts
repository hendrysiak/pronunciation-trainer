// Fresh Passages: Haiku writes one, the core checks it, and the Worker tries
// again with the problems named, up to FRESH_PASSAGE_TRIES times.
import {
  fingerprint,
  FRESH_PASSAGE_SCHEMA,
  FRESH_PASSAGE_TRIES,
  FRESH_PASSAGE_WORDS,
  freshPassageProblems,
  newFreshPassage,
  readDraft,
  type Catalogue,
  type FreshPassage,
  type Lexicon,
  type Passage,
} from "@pronunciation-trainer/core";
import type { DataStore } from "./data-store";
import type { Llm } from "./llm";

/** A versioned prompt from the skill module. */
export interface Prompt {
  version: number;
  model: string;
  system: string;
  instructions: string[];
}

/** Every try was refused by the core; the problems of the last one. */
export class FreshPassageFailed extends Error {
  constructor(readonly problems: string[]) {
    super(`No usable Fresh Passage after ${FRESH_PASSAGE_TRIES} tries: ${problems.join(" ")}`);
    this.name = "FreshPassageFailed";
  }
}

export async function generateFreshPassage(input: {
  llm: Llm;
  prompt: Prompt;
  data: DataStore;
  catalogue: Catalogue;
  lexicon: Lexicon;
  /** The Diagnostic Passage: a Fresh Passage must not repeat it either. */
  passage: Passage;
  id: string;
  learnerId: string;
  now: Date;
  /** Gives up when it fires, between tries or during one. */
  signal?: AbortSignal;
}): Promise<FreshPassage> {
  const { llm, prompt, data, catalogue, lexicon, passage } = input;
  const used = await data.freshFingerprints();
  used.add(fingerprint(passage.chunks.map((c) => c.text).join(" ")));

  let problems: string[] = [];
  for (let attempt = 1; attempt <= FRESH_PASSAGE_TRIES; attempt++) {
    input.signal?.throwIfAborted();
    const answer = await llm.json({
      purpose: "passages",
      model: prompt.model,
      system: prompt.system,
      prompt: request(prompt, catalogue, problems),
      schema: FRESH_PASSAGE_SCHEMA as unknown as Record<string, unknown>,
      maxTokens: 4000,
      ...(input.signal ? { signal: input.signal } : {}),
    });
    const draft = readDraft(answer);
    problems = draft ? freshPassageProblems(draft, catalogue, lexicon, used) : ["The answer did not follow the schema."];
    if (draft && problems.length === 0) {
      const fresh = newFreshPassage(
        draft,
        { id: input.id, learnerId: input.learnerId, now: input.now, promptVersion: prompt.version, model: prompt.model },
        catalogue,
        lexicon,
      );
      await data.saveFreshPassage(fresh);
      return fresh;
    }
    console.warn("fresh passage: try refused", attempt, problems.join(" | "));
  }
  throw new FreshPassageFailed(problems);
}

/** The user message: the instructions, the catalogue items to cover, and what was wrong with the last try. */
function request(prompt: Prompt, catalogue: Catalogue, problems: string[]): string {
  const items = catalogue.items.map((item) => {
    const words = [...item.minimalPairs.flatMap((p) => [p.a.word, p.b.word]), ...item.examples.filter((e) => !e.counterExample).map((e) => e.text)];
    return `- ${item.code} ${item.title}${words.length > 0 ? ` (e.g. ${words.slice(0, 6).join(", ")})` : ""}`;
  });
  return [
    ...prompt.instructions.map((line) => `- ${line}`),
    "",
    `Items to cover (the passage must stay between ${FRESH_PASSAGE_WORDS.min} and ${FRESH_PASSAGE_WORDS.max} words):`,
    ...items,
    ...(problems.length > 0 ? ["", "Your previous passage was rejected. Fix these problems in a new passage:", ...problems.map((p) => `- ${p}`)] : []),
  ].join("\n");
}
