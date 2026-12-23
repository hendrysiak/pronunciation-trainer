// The queue of a quick round: cards of the active Targets mixed with Word List
// words, where a weak card comes back a few cards later. Counting the cards
// towards promotion is in practice.ts (recordCard).
import type { Catalogue } from "./content/catalogue";
import type { ExerciseSets } from "./content/exercise-sets";
import { practiceCards, type PracticeCard } from "./practice";
import { DEFAULT_THRESHOLD, type Rung, type TargetView } from "./targets";
import type { ListedWord } from "./word-reviews";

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
 * The cards of a new round. Every active Target with cards on its rung (free
 * response has none: it is not a card), in random order, and the words, in the
 * order given, take turns until there are `count` or nothing is left. With
 * `wordsFirst`, that many words come before the Targets' cards, and other words
 * only when those run out.
 */
export function buildRound(input: {
  catalogue: Catalogue;
  sets: ExerciseSets;
  /** As `wordQueue` orders them. */
  words: readonly ListedWord[];
  wordsFirst?: number;
  targets: readonly Pick<TargetView, "code" | "rung">[];
  /** From 0 up to 1, like Math.random. */
  random: () => number;
  count?: number;
}): RoundCard[] {
  const { catalogue, sets, words, wordsFirst, targets, random, count = ROUND_CARDS } = input;
  const wordCards = words.map(({ word, ipa }): RoundCard => ({
    card: { kind: "phrase", text: word, ...(ipa === undefined ? {} : { ipa }) },
    target: null,
    returns: 0,
  }));
  const targetCards = targets.map(({ code, rung }) =>
    shuffled(practiceCards(catalogue, sets, code, rung).map((card): RoundCard => ({ card, target: { code, rung }, returns: 0 })), random),
  );
  if (wordsFirst === undefined) return inTurns([...targetCards, wordCards]).slice(0, count);
  return [...wordCards.slice(0, wordsFirst), ...inTurns(targetCards), ...wordCards.slice(wordsFirst)].slice(0, count);
}

/** The first of each list, then the second of each, and so on. */
function inTurns<T>(lists: readonly (readonly T[])[]): T[] {
  const longest = Math.max(0, ...lists.map((l) => l.length));
  return Array.from({ length: longest }, (_, i) => lists.flatMap((l) => l.slice(i, i + 1))).flat();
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
