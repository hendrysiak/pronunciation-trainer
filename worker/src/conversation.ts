// The partner's next line in a conversation. The Worker keeps nothing between
// turns: the app sends the whole history each time.
import { PARTNER_LINE_SCHEMA, readPartnerLine, type BehaviourId, type GrammarItem, type PhraseSetItem, type RangeItem, type TurnRequest } from "@pronunciation-trainer/core";
import type { Prompt } from "./fresh-passages";
import { LlmError, type Llm } from "./llm";

/** The versioned partner prompt from the skill module. */
export interface PartnerPrompt extends Prompt {
  /** Added when the conversation has Conversation Openings, with a part for each kind it has. */
  openings: string[];
  /** Focus Items and Phrase Set items: the partner does not say them first. */
  phrases: string[];
  grammar: string[];
  /** Added in a Challenging Dialogue. */
  behaviours: Record<BehaviourId, string[]>;
  /** Added when the partner has just cut the Learner off. */
  interrupted: string[];
}

export async function partnerLine(input: { llm: Llm; prompt: PartnerPrompt; turn: TurnRequest; signal: AbortSignal }): Promise<string> {
  const { llm, prompt, turn } = input;
  const { scenario, behaviour, interrupted, history } = turn;
  const { focusItems, grammar, phrases } = turn.openings;
  const toSay = [...focusItems.map(focusLine), ...phrases.map(phraseLine)];
  const openings = [...toSay, ...(grammar ? [grammarLine(grammar)] : [])];
  const answer = await llm.json({
    purpose: "conversation",
    model: prompt.model,
    system: prompt.system,
    prompt: [
      ...[
        ...prompt.instructions,
        ...(openings.length > 0 ? prompt.openings : []),
        ...(toSay.length > 0 ? prompt.phrases : []),
        ...(grammar ? prompt.grammar : []),
        ...(behaviour ? prompt.behaviours[behaviour.id] : []),
        ...(interrupted ? prompt.interrupted : []),
      ].map((line) => `- ${line}`),
      "",
      `Who you are: ${scenario.partner}`,
      `The situation, as the learner sees it: ${scenario.title}. ${scenario.brief}`,
      "",
      ...(openings.length > 0 ? ["What the learner is practising:", ...openings, ""] : []),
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

function phraseLine({ phrase, plainer, examples }: PhraseSetItem): string {
  return `- ${phrase} (for example: ${examples[0]}). Fits where a plainer speaker would say: ${plainer}`;
}

function grammarLine({ title, opportunity, examples }: GrammarItem): string {
  return `- Grammar point: ${title} (for example: ${examples[0]!.right}). Applies to: ${opportunity}`;
}
