// Haiku checks one sentence the Learner said with an item of a Phrase Set. The
// core checks its answer and turns it into the grade of a review.
import { phraseCheckSchema, readPhraseCheck, type PhraseCheck, type PhraseSetItem } from "@pronunciation-trainer/core";
import type { Prompt } from "./fresh-passages";
import { LlmError, type Llm } from "./llm";

export async function checkPhrase(input: { llm: Llm; prompt: Prompt; item: PhraseSetItem; sentence: string; signal: AbortSignal }): Promise<PhraseCheck> {
  const { llm, prompt, item, sentence } = input;
  const answer = await llm.json({
    purpose: "phrases",
    model: prompt.model,
    system: prompt.system,
    prompt: [
      ...prompt.instructions.map((line) => `- ${line}`),
      "",
      `The phrase: ${item.code}, ${item.phrase}`,
      `The plainer wording they saw: ${item.plainer}`,
      `Meaning and use: ${item.explanation}`,
      `Examples: ${item.examples.join(" ")}`,
      `A typical mistake: ${item.mistake.wrong} Right: ${item.mistake.right}`,
      `The learner's sentence: ${JSON.stringify(sentence)}`,
    ].join("\n"),
    schema: phraseCheckSchema(),
    maxTokens: 1000,
    signal: input.signal,
  });
  const check = readPhraseCheck(answer, item, sentence);
  if (!check) throw new LlmError("unusable", "the check did not follow the schema or named another item");
  return check;
}
