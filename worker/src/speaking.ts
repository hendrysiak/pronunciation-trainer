// Haiku's part in two speaking exercises: comments on the tone of one message
// said to three people, and a guess of the word the Learner explained. The core
// checks both answers.
import { AUDIENCES, guessSchema, maskedExplanation, readGuess, readToneComments, toneSchema, type Audience, type GuessCard, type Situation, type ToneComment } from "@pronunciation-trainer/core";
import type { Prompt } from "./fresh-passages";
import { LlmError, type Llm } from "./llm";

export async function commentOnTone(input: { llm: Llm; prompt: Prompt; situation: Situation; versions: Record<Audience, string>; signal: AbortSignal }): Promise<ToneComment[]> {
  const { llm, prompt, situation, versions } = input;
  const answer = await llm.json({
    purpose: "register",
    model: prompt.model,
    system: prompt.system,
    prompt: [
      ...prompt.instructions.map((line) => `- ${line}`),
      "",
      `The situation: ${situation.situation}`,
      ...AUDIENCES.map((audience) => `To the ${audience} (${situation[audience]}): ${JSON.stringify(versions[audience])}`),
    ].join("\n"),
    schema: toneSchema(),
    maxTokens: 2000,
    signal: input.signal,
  });
  const comments = readToneComments(answer);
  if (!comments) throw new LlmError("unusable", "the comments did not follow the schema");
  return comments;
}

/** Claude is never told the word, and sees no word that was not allowed. */
export async function guessWord(input: { llm: Llm; prompt: Prompt; card: GuessCard; transcript: string; signal: AbortSignal }): Promise<string> {
  const { llm, prompt, card, transcript } = input;
  const answer = await llm.json({
    purpose: "guessing",
    model: prompt.model,
    system: prompt.system,
    prompt: [...prompt.instructions.map((line) => `- ${line}`), "", `The explanation: ${JSON.stringify(maskedExplanation(transcript, card))}`].join("\n"),
    schema: guessSchema(),
    maxTokens: 500,
    signal: input.signal,
  });
  const guess = readGuess(answer);
  if (!guess) throw new LlmError("unusable", "the guess did not follow the schema");
  return guess;
}
