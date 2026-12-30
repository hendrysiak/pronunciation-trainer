// Conversations with Claude as the partner: what a turn request holds, the
// shape of the partner's line, and the weak words caught in what the Learner
// said. The Learner's utterances are Free Practice Attempts like any other.
import { WEAK_PHONEME_SCORE, type Attempt } from "./attempt";
import type { Behaviour, Behaviours } from "./content/behaviours";
import type { Catalogue, MinimalPair } from "./content/catalogue";
import type { ExerciseSets } from "./content/exercise-sets";
import type { Scenarios, ScenarioText } from "./content/scenarios";
import { phonemeErrors, segmentsOf, type ErrorExample } from "./detection";
import { parseOpenings, type OpeningContent, type Openings } from "./openings";
import { parseIpa } from "./phonemes";
import { CARDS_PER_SESSION, practiceCards } from "./practice";
import { InvalidSubmission } from "./records";
import { SCENARIO_TEXT_LIMITS } from "./scenario-library";
import { plainWords } from "./transcript";

export const CONVERSATION_LIMITS = {
  /** The Learner's utterances in one conversation; each one resends the whole history. */
  utterances: 30,
  /** One utterance: speaking stops by itself after this. */
  utteranceSeconds: 90,
  /** Characters in one utterance: 90 s of fast speech is about 1,800. */
  learnerText: 4000,
  partnerText: 600,
} as const;

/** One line of a conversation. */
export interface Turn {
  speaker: "partner" | "learner";
  text: string;
}

/** `POST /conversation/turn`, read: the scenario, how the partner behaves, what to make room for, and the conversation so far, ending with the Learner. */
export interface TurnRequest {
  scenario: ScenarioText;
  /** Null in an ordinary conversation. */
  behaviour: Behaviour | null;
  /** The time limit ended the Learner's last turn: the partner cuts in. */
  interrupted: boolean;
  /** The partner does not bring the conversation to an end: an audit task has a set length. */
  keepGoing: boolean;
  openings: Openings;
  history: Turn[];
}

/** The content a turn refers to. */
export interface TurnContent extends OpeningContent {
  scenarios: Scenarios;
  behaviours: Behaviours;
}

/**
 * Body of `POST /conversation/turn`: `{ scenarioId, history }` for a scenario
 * from content, or `{ scenario, history }` with the text of one Claude wrote,
 * so a turn never waits for the data repo. Optional: the codes of the
 * Conversation Openings (`focusItems`, `phrases`, `grammar`), the id of a
 * partner `behaviour`, `interrupted: true` with one that cuts in, and
 * `keepGoing: true`. Throws InvalidSubmission.
 */
export function parseTurnRequest(body: unknown, content: TurnContent): TurnRequest {
  const o = fields(body, "body", ["scenarioId", "scenario", "history", "focusItems", "phrases", "grammar", "behaviour", "interrupted", "keepGoing"]);
  if ((o.scenarioId === undefined) === (o.scenario === undefined)) throw new InvalidSubmission("body", "needs a scenarioId or a scenario");
  const scenario = o.scenario === undefined ? content.scenarios.scenarios.find((s) => s.id === o.scenarioId) : scenarioText(o.scenario);
  if (!scenario) throw new InvalidSubmission("scenarioId", "is not a scenario");
  if (!Array.isArray(o.history)) throw new InvalidSubmission("history", "is not a list");
  if (o.history.length > CONVERSATION_LIMITS.utterances * 2) throw new InvalidSubmission("history", "is too long");
  const history = o.history.map((value, i): Turn => {
    const path = `history[${i}]`;
    const { speaker, text } = fields(value, path, ["speaker", "text"]);
    const expected = i % 2 === 0 ? "partner" : "learner";
    if (speaker !== expected) throw new InvalidSubmission(`${path}.speaker`, `must be "${expected}": the two take turns`);
    const max = expected === "partner" ? CONVERSATION_LIMITS.partnerText : CONVERSATION_LIMITS.learnerText;
    if (typeof text !== "string" || text.trim() === "" || text.length > max) {
      throw new InvalidSubmission(`${path}.text`, `must be text of at most ${max} characters`);
    }
    return { speaker: expected, text };
  });
  if (history.length === 0 || history.length % 2 !== 0) throw new InvalidSubmission("history", "must end with the learner");
  if (history[0]!.text !== scenario.opening) throw new InvalidSubmission("history[0].text", "is not the scenario's opening");
  const behaviour = o.behaviour === undefined ? null : content.behaviours.behaviours.find((b) => b.id === o.behaviour);
  if (behaviour === undefined) throw new InvalidSubmission("behaviour", "is not a partner behaviour");
  const { interrupted = false, keepGoing = false } = o;
  if (typeof interrupted !== "boolean" || (interrupted && behaviour?.turnSeconds === undefined)) throw new InvalidSubmission("interrupted", "is only for a partner who cuts in");
  if (typeof keepGoing !== "boolean") throw new InvalidSubmission("keepGoing", "must be true or false");
  return { scenario, behaviour, interrupted, keepGoing, openings: parseOpenings(o, content), history };
}

function scenarioText(value: unknown): ScenarioText {
  const o = fields(value, "scenario", ["title", "brief", "partner", "opening"]);
  const text = (key: keyof ScenarioText): string => {
    const v = o[key];
    const max = SCENARIO_TEXT_LIMITS[key];
    if (typeof v !== "string" || v.trim() === "" || v.length > max) throw new InvalidSubmission(`scenario.${key}`, `must be text of at most ${max} characters`);
    return v;
  };
  return { title: text("title"), brief: text("brief"), partner: text("partner"), opening: text("opening") };
}

function fields(value: unknown, path: string, known: readonly string[]): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new InvalidSubmission(path, "must be an object");
  for (const key of Object.keys(value)) if (!known.includes(key)) throw new InvalidSubmission(`${path}.${key}`, "is not a known field");
  return value as Record<string, unknown>;
}

/** Is there a stop inside the text? Azure also puts one where the Learner paused in the middle of a sentence. */
export function hasInnerStop(text: string): boolean {
  return /[.?!…]\s+\S/u.test(text);
}

/**
 * The JSON schema of the partner's answer. The notes come before the line, so
 * that it is written with them in view; nothing else uses them.
 */
export function partnerAnswerSchema(repunctuate: boolean): Record<string, unknown> {
  const text = { type: "string" };
  const notes = { type: "array", items: text };
  const properties = { ...(repunctuate ? { said: text } : {}), told: notes, open: notes, line: text, ended: { type: "boolean" } };
  return { type: "object", additionalProperties: false, required: Object.keys(properties), properties };
}

export interface PartnerAnswer {
  line: string;
  /** The Learner's last line with the punctuation put right; null when it stays as it is. */
  said: string | null;
  /** The partner's line closes the conversation. */
  ended: boolean;
}

/** The partner's answer to `learnerText`; null if the line cannot be shown. New punctuation is taken only when every word is the same. */
export function readPartnerAnswer(value: unknown, learnerText: string): PartnerAnswer | null {
  const { line, said, ended } = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  if (typeof line !== "string" || line.trim() === "" || line.length > CONVERSATION_LIMITS.partnerText) return null;
  const sameWords = typeof said === "string" && said.length <= CONVERSATION_LIMITS.learnerText && plainWords(said) === plainWords(learnerText);
  return { line: line.trim(), said: sameWords && said.trim() !== learnerText ? said.trim() : null, ended: ended === true };
}

/** A word that came out weak in free speech, with what to practise it on. */
export interface CaughtWord {
  /** Its place in the Attempt's `words`. */
  index: number;
  word: string;
  /** The catalogue item it went wrong on; null when the error is not a typical Polish one. */
  code: string | null;
  /** A minimal pair with the same contrast; null when the item has none. */
  pair: MinimalPair | null;
  /** The weak sound's score, or the word's when no catalogue sound was weak. */
  score: number;
  /** As Azure expected it, without stress marks. */
  ipa: string;
}

/**
 * The weak words of an utterance: those where a catalogue item's detector finds
 * an error in a sound, and any other word scored below 60. An item measured
 * hard wins over an indicative one, then catalogue (priority) order. Function
 * words are left out: they are reduced in natural speech, and practising "to"
 * on its own would train the wrong form.
 */
export function caughtWords(catalogue: Catalogue, sets: ExerciseSets, attempt: Attempt): CaughtWord[] {
  const functionWords = new Set(
    catalogue.items.flatMap((i) => (i.detector.kind === "function-word" ? Object.keys(i.detector.opportunities.weakForms) : [])),
  );
  const items = [...catalogue.items].sort((a, b) => Number(a.measure === "indicative") - Number(b.measure === "indicative"));
  return attempt.words.flatMap((word, index): CaughtWord[] => {
    if (word.errorType === "Omission" || word.errorType === "Insertion" || functionWords.has(word.word.toLowerCase())) return [];
    const base = { index, word: word.word, ipa: word.phonemes.map((p) => p.phoneme).join("") };
    const segments = segmentsOf(word);
    if (segments) {
      for (const item of items) {
        if (item.detector.kind !== "phoneme") continue;
        const error = phonemeErrors(item.detector, word, segments).find((e) => e !== null);
        if (error) return [{ ...base, code: item.code, pair: pairFor(catalogue, sets, item.code, error), score: error.score ?? word.accuracy }];
      }
    }
    return word.accuracy < WEAK_PHONEME_SCORE ? [{ ...base, code: null, pair: null, score: word.accuracy }] : [];
  });
}

/** A stretch of an utterance's transcript; `caught` when it is a weak word to underline. */
export interface TranscriptPiece {
  text: string;
  caught: CaughtWord | null;
}

/**
 * The transcript with punctuation, cut at the caught words. The nth "ship" that
 * was said is the nth in the text. A word written another way in the text (Azure
 * writes "two" as "2") is not marked there; it still goes into the final round.
 */
export function transcriptPieces(attempt: Pick<Attempt, "recognizedText" | "words">, caught: readonly CaughtWord[]): TranscriptPiece[] {
  const text = attempt.recognizedText;
  const lower = (i: number) => attempt.words[i]!.word.toLowerCase();
  const marks = caught.flatMap((c) => {
    const nth = attempt.words.slice(0, c.index).filter((_, i) => lower(i) === lower(c.index)).length;
    const escaped = c.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const found = [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}'’-])${escaped}(?![\\p{L}\\p{N}'’-])`, "giu"))][nth];
    return found ? [{ from: found.index, to: found.index + found[0].length, caught: c }] : [];
  });
  marks.sort((a, b) => a.from - b.from);
  const pieces: TranscriptPiece[] = [];
  let at = 0;
  for (const mark of marks) {
    if (mark.from > at) pieces.push({ text: text.slice(at, mark.from), caught: null });
    pieces.push({ text: text.slice(mark.from, mark.to), caught: mark.caught });
    at = mark.to;
  }
  if (at < text.length) pieces.push({ text: text.slice(at), caught: null });
  return pieces;
}

/** The item's pair closest to the error: with the word itself, else with the expected and the heard sound, else with the expected one. */
function pairFor(catalogue: Catalogue, sets: ExerciseSets, code: string, error: ErrorExample): MinimalPair | null {
  const pairs = practiceCards(catalogue, sets, code).flatMap((c) => (c.kind === "pair" ? [{ a: c.a, b: c.b }] : []));
  const word = error.text.toLowerCase();
  const rank = ({ a, b }: MinimalPair): number => {
    if (a.word.toLowerCase() === word || b.word.toLowerCase() === word) return 3;
    const has = (ipa: string, sound: string | null) => parseIpa(ipa).some((s) => s.phoneme === sound);
    if ((has(a.ipa, error.expected) && has(b.ipa, error.heard)) || (has(b.ipa, error.expected) && has(a.ipa, error.heard))) return 2;
    return has(a.ipa, error.expected) || has(b.ipa, error.expected) ? 1 : 0;
  };
  return pairs.reduce<MinimalPair | null>((best, pair) => (best && rank(best) >= rank(pair) ? best : pair), null);
}

/** The words for the round at the end: each once (at its weakest), weakest first, as many as one practice session has cards. */
export function roundWords(caught: readonly CaughtWord[]): CaughtWord[] {
  const weakest = new Map<string, CaughtWord>();
  for (const c of caught) {
    const key = c.word.toLowerCase();
    const known = weakest.get(key);
    if (!known || c.score < known.score) weakest.set(key, c);
  }
  return [...weakest.values()].sort((a, b) => a.score - b.score).slice(0, CARDS_PER_SESSION);
}
