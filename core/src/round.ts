// The queue of a quick round: cards of the active Targets mixed with Word List
// words, where a weak card comes back a few cards later. Counting the cards
// towards promotion is in practice.ts (recordCard).
import type { Catalogue } from "./content/catalogue";
import type { ExerciseSets } from "./content/exercise-sets";
import type { WordList } from "./content/word-list";
import { practiceCards, type PracticeCard } from "./practice";
import { DEFAULT_THRESHOLD, type Rung, type TargetView } from "./targets";

/** Different cards in one round; weak ones add to it when they come back. */
export const ROUND_CARDS = 12;
/** A card scored below this comes back (spec story 49). */
export const ROUND_PASS_SCORE = DEFAULT_THRESHOLD;
/** How many other cards come before a weak one is back. */
export const RETURN_AFTER = 3;
/** A card comes back at most this often in one round, so one hard sound cannot keep a round going forever. */
export const MAX_RETURNS = 2;

export interface RoundCard {
  card: PracticeCard;
  /** The Target the card trains and the rung it counts on; null for a Word List word. */
  target: { code: string; rung: Rung } | null;
  /** Times it has come back in this round. */
  returns: number;
}

/**
 * The cards of a new round, in random order within each source: every active
 * Target with cards on its rung and the Word List take turns, until there are
 * ROUND_CARDS or nothing is left.
 */
export function buildRound(input: {
  catalogue: Catalogue;
  sets: ExerciseSets;
  wordList: WordList;
  targets: readonly Pick<TargetView, "code" | "rung">[];
  /** From 0 up to 1, like Math.random. */
  random: () => number;
}): RoundCard[] {
  const { catalogue, sets, wordList, targets, random } = input;
  const sources = [
    ...targets.map(({ code, rung }) =>
      roundRung(rung) ? practiceCards(catalogue, sets, code).map((card): RoundCard => ({ card, target: { code, rung }, returns: 0 })) : [],
    ),
    wordList.words.map(({ word, ipa }): RoundCard => ({ card: { kind: "phrase", text: word, ipa }, target: null, returns: 0 })),
  ].map((cards) => shuffled(cards, random));
  const round: RoundCard[] = [];
  for (let i = 0; round.length < ROUND_CARDS && sources.some((s) => i < s.length); i++) {
    round.push(...sources.flatMap((s) => s.slice(i, i + 1)));
  }
  return round.slice(0, ROUND_CARDS);
}

/** Whether a rung has cards for quick rounds. */
function roundRung(rung: Rung): boolean {
  return rung === "minimal-pairs";
}

/**
 * The queue after its first card was scored: without it, or with it back after
 * RETURN_AFTER other cards (at the end when fewer are left) if the score is
 * below ROUND_PASS_SCORE or there is none. Pure.
 */
export function nextCards(queue: readonly RoundCard[], score: number | null): RoundCard[] {
  const [first, ...rest] = queue;
  if (!first || (score !== null && score >= ROUND_PASS_SCORE) || first.returns >= MAX_RETURNS) return rest;
  return [...rest.slice(0, RETURN_AFTER), { ...first, returns: first.returns + 1 }, ...rest.slice(RETURN_AFTER)];
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
