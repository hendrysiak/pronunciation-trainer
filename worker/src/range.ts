// Haiku goes through a finished conversation: where Range Catalogue items
// fitted, were used or tried, and how a few of the Learner's sentences could be
// richer; and which Phrase Set items they used. The core checks its answer.
import { rangeAnalysisSchema, readRangeAnalysis, type PhraseSetItem, type RangeItem, type RangeQuestion, type RangeRecord, type Turn } from "@pronunciation-trainer/core";
import type { Prompt } from "./fresh-passages";
import { LlmError, type Llm } from "./llm";

export async function analyseRange(input: { llm: Llm; prompt: Prompt; lines: Turn[]; question: RangeQuestion; signal: AbortSignal }): Promise<Pick<RangeRecord, "items" | "suggestions" | "phrases">> {
  const { llm, prompt, lines, question } = input;
  const answer = await llm.json({
    purpose: "range",
    model: prompt.model,
    system: prompt.system,
    prompt: [
      ...prompt.instructions.map((line) => `- ${line}`),
      "",
      ...section("Practised now", question.focus),
      ...section("Practised before", question.acquired),
      ...section("Only watched", question.watched),
      ...(question.phrases.length > 0 ? ["Phrases learned before:", ...question.phrases.map(phraseLine), ""] : []),
      "The conversation:",
      ...lines.map((l) => `${l.speaker === "partner" ? "Other" : "Learner"}: ${l.text}`),
    ].join("\n"),
    schema: rangeAnalysisSchema(),
    maxTokens: 8_000,
    signal: input.signal,
  });
  const analysis = readRangeAnalysis(answer, lines, question);
  if (!analysis) throw new LlmError("unusable", "the range analysis did not follow the schema");
  return analysis;
}

function section(title: string, items: readonly RangeItem[]): string[] {
  return items.length === 0 ? [] : [`${title}:`, ...items.map(itemLine), ""];
}

function itemLine({ code, title, forms, examples, fits }: RangeItem): string {
  const wording = forms ? `wording: ${forms.map((f) => f.text).join(", ")}` : `for example: ${examples[0]}`;
  return `- ${code}, ${title} (${wording}). Fits: ${fits}`;
}

function phraseLine({ code, phrase, plainer, examples }: PhraseSetItem): string {
  return `- ${code}, ${phrase} (for example: ${examples[0]}). Means: ${plainer}`;
}
