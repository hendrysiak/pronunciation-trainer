// Without the Word: the Learner explains a word aloud without saying it or the
// three words on its card, and Claude guesses it from the transcript.
import type { GuessCard, GuessCards } from "./content/speaking";
import { InvalidSubmission } from "./records";
import type { SpeakingResponse } from "./speaking";
import { readFields } from "./transcript";

/** How long one explanation can take. */
export const EXPLAIN_SECONDS = 45;
/** Far above 45 seconds of speech. */
export const MAX_EXPLANATION = 1500;
const MAX_GUESS_LENGTH = 60;

/** What Claude sees in place of a word that was not allowed. */
const MASK = "[…]";

/** The word with its regular endings. Some are not English words, which does no harm: nobody says them. */
function inflections(word: string): string[] {
  const w = word.toLowerCase();
  const stem = w.replace(/e$/, "");
  const forms = [w, `${w}s`, `${w}es`, `${stem}ed`, `${stem}ing`];
  if (/[^aeiou]y$/.test(w)) forms.push(`${w.slice(0, -1)}ies`, `${w.slice(0, -1)}ied`);
  if (/[^aeiou][aeiou][bdglmnprt]$/.test(w)) forms.push(`${w}${w.at(-1)}ed`, `${w}${w.at(-1)}ing`);
  if (/ie$/.test(w)) forms.push(`${w.slice(0, -2)}ying`);
  return forms;
}

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu;
const plain = (token: string) => token.toLowerCase().replace(/['’]s$/, "").replace(/[^\p{L}\p{N}]/gu, "");

type Rule = Pick<GuessCard, "word" | "banned" | "forms">;

/** Where the transcript breaks the rule. A compound that was heard as two words ("dead line") counts too. */
function violations(transcript: string, { word, banned, forms = [] }: Rule): { text: string; start: number; end: number }[] {
  const refused = new Set([...[word, ...banned].flatMap(inflections), ...forms.map((f) => f.toLowerCase())]);
  const tokens = [...transcript.matchAll(WORD)].map((m) => ({ plain: plain(m[0]), start: m.index, end: m.index + m[0].length }));
  const found: { text: string; start: number; end: number }[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const [one, two] = [tokens[i]!, tokens[i + 1]];
    const last = refused.has(one.plain) ? one : two && !refused.has(two.plain) && refused.has(one.plain + two.plain) ? two : null;
    if (!last) continue;
    found.push({ text: transcript.slice(one.start, last.end), start: one.start, end: last.end });
    if (last === two) i++;
  }
  return found;
}

/** The words of the card, in any form, that were said: as they were said, each once. */
export function bannedWords(transcript: string, card: Rule): string[] {
  return [...new Set(violations(transcript, card).map((v) => v.text.toLowerCase()))];
}

/** The transcript as Claude gets it: without the words that would give the answer away. */
export function maskedExplanation(transcript: string, card: Rule): string {
  let masked = "";
  let from = 0;
  for (const { start, end } of violations(transcript, card)) {
    masked += transcript.slice(from, start) + MASK;
    from = end;
  }
  return masked + transcript.slice(from);
}

/** Whether a guess names the card's word, in any form or spelling, or another name for the same thing. */
export function isGuessed(guess: string, { word, accept = [] }: Pick<GuessCard, "word" | "accept">): boolean {
  const key = (text: string) => plain(text.toLowerCase().replace(/^(an?|the)\s+/, ""));
  const said = key(guess);
  return [word, ...accept].some((name) => inflections(key(name)).includes(said) || inflections(said).includes(key(name)));
}

/** The body of `POST /words/guess`. */
export interface ExplanationSubmission {
  /** The card's id. */
  card: string;
  /** What the Learner said. */
  transcript: string;
}

/** Body of the answer to `POST /words/guess`. */
export interface GuessResponse extends SpeakingResponse {
  guess: string;
  guessed: boolean;
  /** Words that were not allowed, as they were said. */
  banned: string[];
}

/** Reads `POST /words/guess`. Throws InvalidSubmission. */
export function parseExplanation(body: unknown, { cards }: GuessCards): { card: GuessCard; transcript: string } {
  const o = readFields(body, "body", ["card", "transcript"]);
  const card = cards.find((c) => c.id === o.card);
  if (!card) throw new InvalidSubmission("card", "is not a card of Without the Word");
  if (typeof o.transcript !== "string" || o.transcript.trim() === "" || o.transcript.length > MAX_EXPLANATION) {
    throw new InvalidSubmission("transcript", `must be text of at most ${MAX_EXPLANATION} characters`);
  }
  return { card, transcript: o.transcript.trim() };
}

/** The JSON schema of Claude's guess. */
export function guessSchema(): Record<string, unknown> {
  return { type: "object", additionalProperties: false, required: ["guess"], properties: { guess: { type: "string" } } };
}

/** Claude's guess; null if it does not follow the schema. */
export function readGuess(value: unknown): string | null {
  const guess = typeof value === "object" && value !== null ? (value as { guess?: unknown }).guess : null;
  return typeof guess === "string" && guess.trim() !== "" && guess.length <= MAX_GUESS_LENGTH ? guess.trim() : null;
}
