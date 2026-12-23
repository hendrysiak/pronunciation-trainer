// What the Claude API costs this month: each answer's tokens at list price,
// added up by what the answer was for.
import { monthOf } from "./records";

/** What the Worker asks Claude for. */
export const CLAUDE_PURPOSES = ["conversation", "tips", "scenarios", "passages", "grammar", "range", "phrases", "register", "guessing", "translation", "comprehension", "audit"] as const;
export type ClaudePurpose = (typeof CLAUDE_PURPOSES)[number];

/** Tokens of one answer, as the API bills them. */
export interface ClaudeTokens {
  /** Input tokens that did not go through the prompt cache. */
  input: number;
  cacheWrite: number;
  cacheRead: number;
  /** Thinking included. */
  output: number;
}

/** USD per million tokens. */
interface Price {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

/** Haiku 5.5 costs more when the whole prompt is longer than this. */
const HAIKU_LONG_PROMPT = 100_000;

/** List prices, checked 2026-12-23: https://platform.claude.com/docs/en/about-claude/pricing */
const PRICES: Record<string, (promptTokens: number) => Price> = {
  "claude-haiku-5-5": (prompt) =>
    prompt > HAIKU_LONG_PROMPT
      ? { input: 0.5, cacheWrite: 0.625, cacheRead: 0.05, output: 2.5 }
      : { input: 0.1, cacheWrite: 0.125, cacheRead: 0.01, output: 0.5 },
  "claude-sonnet-5-5": () => ({ input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 }),
};

/** The cost of one answer in USD; null for a model without a known price. */
export function claudeCost(model: string, tokens: ClaudeTokens): number | null {
  if (!Object.hasOwn(PRICES, model)) return null;
  const { input, cacheWrite, cacheRead, output } = tokens;
  const price = PRICES[model]!(input + cacheWrite + cacheRead);
  return (input * price.input + cacheWrite * price.cacheWrite + cacheRead * price.cacheRead + output * price.output) / 1_000_000;
}

export interface PurposeSpend {
  /** Answers received, unusable ones included: they are billed too. */
  calls: number;
  usd: number;
}

/** Body of `GET /claude/spend`. */
export interface ClaudeSpend {
  /** UTC, `YYYY-MM`. */
  month: string;
  usd: number;
  /** UTC day counting began, `YYYY-MM-DD`; null before the first answer. */
  since: string | null;
  purposes: Record<ClaudePurpose, PurposeSpend>;
}

/** The month of `now` from its stored counts; a purpose without any is zero. */
export function claudeSpend(now: Date, stored: Partial<Record<ClaudePurpose, PurposeSpend>>, since: string | null): ClaudeSpend {
  const purposes = Object.fromEntries(CLAUDE_PURPOSES.map((p) => [p, stored[p] ?? { calls: 0, usd: 0 }])) as ClaudeSpend["purposes"];
  return { month: monthOf(now), usd: Object.values(purposes).reduce((sum, p) => sum + p.usd, 0), since, purposes };
}
