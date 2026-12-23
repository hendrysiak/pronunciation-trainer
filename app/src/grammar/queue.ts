import { CONVERSATION_LIMITS, type AttemptSubmission, type GrammarRecord, type GrammarTextRequest, type Turn } from "@pronunciation-trainer/core";
import type { ApiResult } from "../api";
import { createTextQueue } from "../text-queue";

export type GrammarQueue = ReturnType<typeof createGrammarQueue>;

/** Texts on their way to the grammar analysis. */
export function createGrammarQueue(options: {
  send: (text: GrammarTextRequest) => Promise<ApiResult<GrammarRecord>>;
  /** Told how many texts are waiting whenever that changes. */
  onChange?: (waiting: number) => void;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
}) {
  return createTextQueue<GrammarTextRequest, GrammarRecord>({ key: "grammar-queue", isText: ({ lines }) => Array.isArray(lines), ...options });
}

/** One spoken answer and the question it answers, as lines to analyse; null when nothing was recognised. */
export function answerLines(question: string, attempts: readonly AttemptSubmission[]): Turn[] | null {
  const text = attempts.map((a) => a.attempt.recognizedText).join(" ").trim().slice(0, CONVERSATION_LIMITS.learnerText);
  return text === "" ? null : [{ speaker: "partner", text: question }, { speaker: "learner", text }];
}
