// What Haiku does for grammar practice; the core checks all of it.
// Haiku goes through what the Learner said or wrote and marks every place where
// a Grammar Catalogue item applies, right or wrong. It also writes the exercises
// and questions of a Grammar Target and judges the answers they cannot settle themselves.
import {
  GRAMMAR_SESSION_ITEMS,
  grammarAnalysisSchema,
  grammarExercisesSchema,
  grammarQuestionsSchema,
  grammarVerdictSchema,
  MIN_GRAMMAR_SESSION_ITEMS,
  readGrammarAnalysis,
  readGrammarExercises,
  readGrammarQuestions,
  readGrammarVerdict,
  rungPatterns,
  USE_QUESTIONS,
  type GrammarCatalogue,
  type GrammarCounts,
  type GrammarExercise,
  type GrammarItem,
  type GrammarQuestion,
  type GrammarVerdict,
  type ExerciseRung,
  type Turn,
} from "@pronunciation-trainer/core";
import type { Prompt } from "./fresh-passages";
import { LlmError, type Llm } from "./llm";

export async function analyseGrammar(input: { llm: Llm; prompt: Prompt; lines: Turn[]; catalogue: GrammarCatalogue; signal: AbortSignal }): Promise<GrammarCounts> {
  const { llm, prompt, lines, catalogue } = input;
  const answer = await llm.json({
    purpose: "grammar",
    model: prompt.model,
    system: prompt.system,
    prompt: [
      ...prompt.instructions.map((line) => `- ${line}`),
      "",
      "The items:",
      ...catalogue.items.map((i) => `- ${i.code}, ${i.title}. The error: ${i.error} Applies to: ${i.opportunity}`),
      "",
      "The text:",
      ...lines.map((l) => `${l.speaker === "partner" ? "Other" : "Learner"}: ${l.text}`),
    ].join("\n"),
    schema: grammarAnalysisSchema(catalogue),
    // Room for every place in a long conversation.
    maxTokens: 16_000,
    signal: input.signal,
  });
  const counts = readGrammarAnalysis(answer, lines, catalogue);
  if (!counts) throw new LlmError("unusable", "the grammar analysis did not follow the schema");
  return counts;
}

/** The versioned prompt for exercises from the skill module. */
export interface GrammarItemsPrompt extends ThemedPrompt {
  /** Added when the answers are said aloud. */
  spoken: string[];
}

interface ThemedPrompt extends Prompt {
  /** Situations to draw from, so that sessions on one Target differ. */
  themes: string[];
}

/** Asked for beyond what a session needs, because some are rejected. */
const SPARE_ITEMS = 4;
const THEMES_PER_SET = 5;

/** Other themes for each set and each try, from a random place in the list. */
function themesFor({ themes }: ThemedPrompt, from: number, tries: number): string {
  const start = Math.floor(from * themes.length) + tries * THEMES_PER_SET * 3;
  return Array.from({ length: THEMES_PER_SET }, (_, i) => themes[(start + i * 3) % themes.length]).join("; ");
}

/** A session's exercises. Those that do not match their pattern are dropped, and asked for once more if too few are left. */
export async function writeGrammarItems(input: {
  llm: Llm;
  prompt: GrammarItemsPrompt;
  item: GrammarItem;
  rung: ExerciseRung;
  signal: AbortSignal;
  /** From 0 up to 1, like Math.random. */
  random?: () => number;
}): Promise<GrammarExercise[]> {
  const { llm, prompt, item, rung, signal, random = Math.random } = input;
  const needed = GRAMMAR_SESSION_ITEMS[rung];
  const from = random();
  let exercises: GrammarExercise[] = [];
  for (let tries = 0; tries < 2 && exercises.length < needed; tries++) {
    const answer = await llm.json({
      purpose: "grammar",
      model: prompt.model,
      system: prompt.system,
      prompt: [
        ...[...prompt.instructions, ...(rung === "say" ? prompt.spoken : [])].map((line) => `- ${line}`),
        "",
        `The error: ${item.title}. ${item.error}`,
        `Applies to: ${item.opportunity}`,
        "",
        "The patterns:",
        ...rungPatterns(item, rung).map(({ id, kind, instruction, options, sample, guidance }) => `- ${JSON.stringify({ id, kind, instruction, options, sample, guidance })}`),
        "",
        `How many exercises: ${needed - exercises.length + SPARE_ITEMS}`,
        `Situations to draw from: ${themesFor(prompt, from, tries)}`,
        ...(exercises.length > 0 ? [`Written already, do not repeat: ${exercises.map((e) => e.prompt).join(" | ")}`] : []),
      ].join("\n"),
      schema: grammarExercisesSchema(item, rung),
      maxTokens: 8000,
      signal,
    });
    exercises = [...exercises, ...readGrammarExercises(item, rung, answer, exercises)];
  }
  if (exercises.length < MIN_GRAMMAR_SESSION_ITEMS) throw new LlmError("unusable", `only ${exercises.length} exercises match their pattern`);
  return exercises.slice(0, needed);
}

/** The versioned prompt for questions answered in free speech. */
export type GrammarQuestionsPrompt = ThemedPrompt;

/** The questions of a session on the last rung; asked for once more if too few can be used. */
export async function writeGrammarQuestions(input: {
  llm: Llm;
  prompt: GrammarQuestionsPrompt;
  item: GrammarItem;
  signal: AbortSignal;
  /** From 0 up to 1, like Math.random. */
  random?: () => number;
}): Promise<GrammarQuestion[]> {
  const { llm, prompt, item, signal, random = Math.random } = input;
  const from = random();
  let questions: GrammarQuestion[] = [];
  for (let tries = 0; tries < 2 && questions.length < USE_QUESTIONS; tries++) {
    const answer = await llm.json({
      purpose: "grammar",
      model: prompt.model,
      system: prompt.system,
      prompt: [
        ...prompt.instructions.map((line) => `- ${line}`),
        "",
        `The grammar item: ${item.title}. The typical error: ${item.error}`,
        `Applies to: ${item.opportunity}`,
        "",
        "The patterns:",
        ...item.patterns.filter((p) => p.kind === "prompt").map(({ id, instruction, sample, guidance }) => `- ${JSON.stringify({ id, instruction, sample, guidance })}`),
        "",
        `How many questions: ${USE_QUESTIONS + 1}`,
        `Topics to draw from: ${themesFor(prompt, from, tries)}`,
      ].join("\n"),
      schema: grammarQuestionsSchema(item),
      maxTokens: 2000,
      signal,
    });
    questions = [...questions, ...readGrammarQuestions(item, answer, questions)];
  }
  if (questions.length < USE_QUESTIONS) throw new LlmError("unusable", `only ${questions.length} questions can be used`);
  return questions.slice(0, USE_QUESTIONS);
}

/** The versioned prompt for a verdict on one answer. */
export interface GrammarAnswerPrompt extends Prompt {
  /** Added when the answer was said aloud. */
  spoken: string[];
}

export async function judgeGrammarAnswer(input: { llm: Llm; prompt: GrammarAnswerPrompt; item: GrammarItem; exercise: GrammarExercise; answer: string; spoken: boolean; signal: AbortSignal }): Promise<GrammarVerdict> {
  const { llm, prompt, item, exercise } = input;
  const verdict = readGrammarVerdict(
    await llm.json({
      purpose: "grammar",
      model: prompt.model,
      system: prompt.system,
      prompt: [
        ...[...prompt.instructions, ...(input.spoken ? prompt.spoken : [])].map((line) => `- ${line}`),
        "",
        `The trained grammar: ${item.title}. The typical error: ${item.error}`,
        `The exercise: ${exercise.instruction}`,
        `Sentence: ${exercise.prompt}`,
        ...(exercise.cue ? [`Cue: ${exercise.cue}`] : []),
        `Expected: ${[exercise.answer, ...(exercise.accept ?? [])].join(" / ")}`,
        `The learner's answer: ${JSON.stringify(input.answer)}`,
      ].join("\n"),
      schema: grammarVerdictSchema(),
      maxTokens: 1000,
      signal: input.signal,
    }),
  );
  if (!verdict) throw new LlmError("unusable", "the verdict did not follow the schema");
  return verdict;
}
