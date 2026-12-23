// Haiku goes through what the Learner said or wrote and marks every place where
// a Grammar Catalogue item applies, right or wrong. The core checks the quotes.
import { grammarAnalysisSchema, readGrammarAnalysis, type GrammarCatalogue, type GrammarCounts, type Turn } from "@pronunciation-trainer/core";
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
