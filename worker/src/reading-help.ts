// Haiku's part in the Reading Room: what a word or a sentence means, three
// questions about what was read, and marks for answers in the Learner's own
// words. The core checks every answer.
import {
  checkResults,
  marksSchema,
  openAnswers,
  questionsSchema,
  readQuestions,
  readTranslation,
  translationSchema,
  type AnswerResult,
  type CheckAnswers,
  type ReadingQuestion,
  type Translation,
  type TranslationRequest,
  readSentenceTranslation,
  sentenceTranslationSchema,
  type SentenceRequest,
  type SentenceTranslation,
} from "@pronunciation-trainer/core";
import type { Prompt } from "./fresh-passages";
import { LlmError, type Llm } from "./llm";

interface Ask {
  llm: Llm;
  prompt: Prompt;
  signal: AbortSignal;
}

const lines = (prompt: Prompt) => prompt.instructions.map((line) => `- ${line}`);

export async function translateWord({ llm, prompt, signal, request }: Ask & { request: TranslationRequest }): Promise<Translation> {
  const answer = await llm.json({
    purpose: "translation",
    model: prompt.model,
    system: prompt.system,
    prompt: [...lines(prompt), "", `The sentence: ${JSON.stringify(request.sentence)}`, `The tapped word: ${JSON.stringify(request.word)}`].join("\n"),
    schema: translationSchema(),
    maxTokens: 500,
    signal,
  });
  const translation = readTranslation(answer);
  if (!translation) throw new LlmError("unusable", "the translation did not follow the schema");
  return translation;
}

export async function translateSentence({ llm, prompt, signal, request }: Ask & { request: SentenceRequest }): Promise<SentenceTranslation> {
  const answer = await llm.json({
    purpose: "translation",
    model: prompt.model,
    system: prompt.system,
    prompt: [...lines(prompt), "", `The text around it: ${JSON.stringify(request.context)}`, `The sentence: ${JSON.stringify(request.sentence)}`].join("\n"),
    schema: sentenceTranslationSchema(),
    maxTokens: 1500,
    signal,
  });
  const translation = readSentenceTranslation(answer);
  if (!translation) throw new LlmError("unusable", "the translation did not follow the schema");
  return translation;
}

export async function writeQuestions({ llm, prompt, signal, text }: Ask & { text: string }): Promise<ReadingQuestion[]> {
  const answer = await llm.json({
    purpose: "comprehension",
    model: prompt.model,
    system: prompt.system,
    prompt: [...lines(prompt), "", "The passage:", text].join("\n"),
    schema: questionsSchema(),
    maxTokens: 2000,
    signal,
  });
  const questions = readQuestions(answer, Math.random);
  if (!questions) throw new LlmError("unusable", "fewer than three usable questions");
  return questions;
}

/** Claude is asked only about answers in the Learner's own words. */
export async function markAnswers({ llm, prompt, signal, check }: Omit<Ask, "llm"> & { llm: Llm | null; check: CheckAnswers }): Promise<AnswerResult[]> {
  const open = openAnswers(check);
  let marks: unknown = null;
  if (open.length > 0) {
    if (!llm) throw new LlmError("unavailable", "no API key");
    marks = await llm.json({
      purpose: "comprehension",
      model: prompt.model,
      system: prompt.system,
      prompt: [
        ...lines(prompt),
        ...open.flatMap(({ index, question, text, spoken }) => [
          "",
          `${index + 1}. Question: ${question.question}`,
          `Right answer: ${question.options[question.right]}`,
          `The reader's answer${spoken ? " (spoken)" : ""}: ${JSON.stringify(text)}`,
        ]),
      ].join("\n"),
      schema: marksSchema(),
      maxTokens: 1500,
      signal,
    });
  }
  const results = checkResults(check, marks);
  if (!results) throw new LlmError("unusable", "an answer was not marked");
  return results;
}
