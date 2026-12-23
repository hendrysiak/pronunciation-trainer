// The partner's next line in a conversation. The Worker keeps nothing between
// turns: the app sends the whole history each time.
import { PARTNER_LINE_SCHEMA, readPartnerLine, type RangeItem, type TurnRequest } from "@pronunciation-trainer/core";
import type { Prompt } from "./fresh-passages";
import { LlmError, type Llm } from "./llm";

/** The versioned partner prompt from the skill module. */
export interface PartnerPrompt extends Prompt {
  /** Added when the conversation carries Focus Items. */
  focusItems: string[];
}

export async function partnerLine(input: { llm: Llm; prompt: PartnerPrompt; turn: TurnRequest; signal: AbortSignal }): Promise<string> {
  const { llm, prompt, turn } = input;
  const { scenario, focusItems, history } = turn;
  const answer = await llm.json({
    purpose: "conversation",
    model: prompt.model,
    system: prompt.system,
    prompt: [
      ...[...prompt.instructions, ...(focusItems.length > 0 ? prompt.focusItems : [])].map((line) => `- ${line}`),
      "",
      `Who you are: ${scenario.partner}`,
      `The situation, as the learner sees it: ${scenario.title}. ${scenario.brief}`,
      "",
      ...(focusItems.length > 0 ? ["What the learner is practising:", ...focusItems.map(focusLine), ""] : []),
      "The conversation so far:",
      ...history.map((t) => `${t.speaker === "partner" ? "You" : "Learner"}: ${t.text}`),
      "",
      "Write your next line.",
    ].join("\n"),
    schema: PARTNER_LINE_SCHEMA as unknown as Record<string, unknown>,
    maxTokens: 500,
    signal: input.signal,
  });
  const line = readPartnerLine(answer);
  if (line === null) throw new LlmError("unusable", "the partner's line did not follow the schema");
  return line;
}

function focusLine({ title, forms, examples, fits }: RangeItem): string {
  const wording = forms ? `wording: ${forms.map((f) => f.text).join(", ")}` : `for example: ${examples[0]}`;
  return `- ${title} (${wording}). Fits: ${fits}`;
}
