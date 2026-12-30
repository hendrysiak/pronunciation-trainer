import { describe, expect, it } from "vitest";
import {
  assessRound,
  buildRound,
  CARDS_PER_SESSION,
  defaultSettings,
  emptyWords,
  listedWords,
  wordQueue,
  loadCatalogue,
  loadExerciseSets,
  loadLexicon,
  loadWordList,
  MAX_RETURNS,
  nextCards,
  noTargets,
  parseCardSubmission,
  parseTargets,
  recordCard,
  ROUND_CARDS,
  SCHEMA_VERSION,
  SESSION_CARDS,
  targetViews,
  type AttemptSubmission,
  type RoundCard,
  type Rung,
  type Targets,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import setsJson from "../../content/exercise-sets.v1.json" with { type: "json" };
import lexiconJson from "../../content/lexicon/lexicon.v1.json" with { type: "json" };
import wordListJson from "../../content/word-list.v1.json" with { type: "json" };

const catalogue = loadCatalogue(catalogueJson);
const sets = loadExerciseSets(setsJson, catalogue);
const wordList = loadWordList(wordListJson, catalogue);
const NOW = new Date("2026-12-22T10:00:00Z");
const context = { catalogue, sets, settings: defaultSettings(), lexicon: loadLexicon(lexiconJson), now: NOW };

const word = (text: string): RoundCard => ({ card: { kind: "phrase", text }, target: null, returns: 0 });
const texts = (queue: RoundCard[]) => queue.map((c) => (c.card.kind === "pair" ? `${c.card.a.word}/${c.card.b.word}` : c.card.text));

describe("buildRound", () => {
  const words = wordQueue(listedWords(wordList, emptyWords("learner-1")), NOW, () => 0.3);
  const build = (targets: { code: string; rung: Rung }[]) =>
    buildRound({ catalogue, sets, words, targets, random: () => 0.3 });

  it("mixes the active Targets and the Word List in turns, each card once", () => {
    const round = build([{ code: "G3", rung: "minimal-pairs" }, { code: "G4", rung: "minimal-pairs" }]);
    expect(round).toHaveLength(ROUND_CARDS);
    expect(round.slice(0, 6).map((c) => c.target?.code ?? "word")).toEqual(["G3", "G4", "word", "G3", "G4", "word"]);
    expect(new Set(texts(round)).size).toBe(ROUND_CARDS);
  });

  it("takes the cards of the Target's rung, and leaves out one on free response", () => {
    const round = build([{ code: "G3", rung: "shadowing" }, { code: "G4", rung: "free-response" }]);
    expect(round.filter((c) => c.target).every((c) => c.card.kind === "shadow" && c.target!.code === "G3")).toBe(true);
    expect(round.slice(0, 2).map((c) => c.target?.code ?? "word")).toEqual(["G3", "word"]);
  });

  it("holds only words when there are no Targets yet", () => {
    const round = build([]);
    expect(round).toHaveLength(ROUND_CARDS);
    expect(round.every((c) => c.target === null)).toBe(true);
  });
});

describe("buildRound for a warm-up", () => {
  const words = wordQueue(listedWords(wordList, emptyWords("learner-1")), NOW, () => 0.3);
  const build = (targets: { code: string; rung: Rung }[], wordsFirst: number, count: number) =>
    buildRound({ catalogue, sets, words, targets, random: () => 0.3, wordsFirst, count }).map((c) => c.target?.code ?? "word");

  it("puts the due words first, in their order, then the Targets' cards", () => {
    expect(build([{ code: "G3", rung: "minimal-pairs" }, { code: "G4", rung: "minimal-pairs" }], 3, 7)).toEqual(["word", "word", "word", "G3", "G4", "G3", "G4"]);
    expect(texts(buildRound({ catalogue, sets, words, targets: [], random: () => 0.3, wordsFirst: 2, count: 2 }))).toEqual(words.slice(0, 2).map((w) => w.word));
  });

  it("takes other words only when there are no more cards of Targets", () => {
    expect(build([{ code: "G4", rung: "free-response" }], 0, 3)).toEqual(["word", "word", "word"]);
  });
});

describe("nextCards", () => {
  const queue = ["a", "b", "c", "d", "e"].map(word);

  it("drops a card that reached 80", () => {
    expect(texts(nextCards(queue, 80))).toEqual(["b", "c", "d", "e"]);
  });

  it("brings a card below 80, or one with nothing to score, back after three others", () => {
    expect(texts(nextCards(queue, 79))).toEqual(["b", "c", "d", "a", "e"]);
    expect(texts(nextCards(queue, null))).toEqual(["b", "c", "d", "a", "e"]);
  });

  it("brings it back at the end when fewer are left, and only so many times", () => {
    let left = nextCards([word("a"), word("b")], 40);
    expect(texts(left)).toEqual(["b", "a"]);
    left = nextCards(left, 90);
    for (let i = 1; i < MAX_RETURNS; i++) left = nextCards(left, 40);
    expect(texts(left)).toEqual(["a"]);
    expect(nextCards(left, 40)).toEqual([]);
    expect(nextCards([], 40)).toEqual([]);
  });
});

/** "ship sheep", or "pin tie" for the aspiration item, with the trained sounds at `score`. */
function said(code: string, score: number): AttemptSubmission {
  const words: [string, string[], string][] = code === "G1" ? [["pin", ["p", "ɪ", "n"], "p"], ["tie", ["t", "aɪ"], "t"]] : [["ship", ["ʃ", "ɪ", "p"], "ɪ"], ["sheep", ["ʃ", "i", "p"], "i"]];
  const text = words.map(([w]) => w).join(" ");
  return {
    activity: "targeted-practice",
    audioSeconds: 3,
    attempt: {
      schemaVersion: SCHEMA_VERSION,
      referenceText: text,
      recognizedText: text,
      scores: { pronunciation: 90, accuracy: 90, fluency: 90, completeness: 100, prosody: null },
      words: words.map(([w, phonemes, trained]) => ({
        word: w,
        accuracy: 90,
        errorType: "None",
        phonemes: phonemes.map((phoneme) => ({ phoneme, accuracy: phoneme === trained ? score : 95, alternatives: [] })),
      })),
    },
  };
}

const active = (code: string, rung: Rung = "minimal-pairs"): Targets => ({
  ...noTargets(),
  active: [{ code, rung, since: NOW.toISOString(), demoted: false, sessions: [], practised: 0 }],
});

/** Counts cards number `from` to `to`, all with one score. */
function cards(targets: Targets, code: string, from: number, to: number, score: number) {
  let outcome = { targets, session: null, promotion: null } as ReturnType<typeof recordCard>;
  for (let n = from; n <= to; n++) {
    outcome = recordCard(outcome.targets, { cardId: `round-0001-${n}`, code, rung: "minimal-pairs", attempts: [said(code, score)] }, context);
  }
  return outcome;
}

describe("recordCard", () => {
  it("keeps cards of a short round and makes a session once there are enough", () => {
    const short = cards(active("G3"), "G3", 1, CARDS_PER_SESSION - 1, 90);
    expect(short.session).toBeNull();
    expect(targetViews(catalogue, short.targets, defaultSettings())[0]).toMatchObject({ roundCards: CARDS_PER_SESSION - 1, passedInARow: 0 });
    // Stored and read back between rounds.
    const stored = parseTargets(JSON.parse(JSON.stringify(short.targets)), catalogue)!;
    expect(stored).toEqual(short.targets);

    const full = cards(stored, "G3", CARDS_PER_SESSION, CARDS_PER_SESSION, 50);
    // 7 cards at 90 and one at 50.
    expect(full.session).toMatchObject({ score: 85, passed: true, rung: "minimal-pairs" });
    expect(targetViews(catalogue, full.targets, defaultSettings())[0]).toMatchObject({ roundCards: 0, passedInARow: 1, score: 85 });
  });

  it("moves the Target up after two passed sessions of cards, and drops cards left over from the old rung", () => {
    const { targets, promotion } = cards(active("G3"), "G3", 1, CARDS_PER_SESSION * 2, 90);
    expect(promotion).toEqual({ code: "G3", from: "minimal-pairs", to: "reading-aloud" });
    const late = cards(targets, "G3", 50, 50, 90);
    expect(late.targets).toBe(targets);
  });

  it("needs as many cards as a session has on the rung", () => {
    let targets = active("G3", "reading-aloud");
    for (let n = 1; n <= SESSION_CARDS["reading-aloud"]; n++) {
      ({ targets } = recordCard(targets, { cardId: `round-0001-${n}`, code: "G3", rung: "reading-aloud", attempts: [said("G3", 90)] }, context));
    }
    expect(targets.active[0]).toMatchObject({ practised: 1, sessions: [{ rung: "reading-aloud", passed: true }] });
  });

  it("counts a card sent again once, also the one that finished a session", () => {
    const one = cards(active("G3"), "G3", 1, 1, 90).targets;
    expect(cards(one, "G3", 1, 1, 90).targets).toBe(one);
    const full = cards(one, "G3", 2, CARDS_PER_SESSION, 90).targets;
    expect(cards(full, "G3", CARDS_PER_SESSION, CARDS_PER_SESSION, 90).targets).toBe(full);
  });

  it("changes nothing for an item that is not active", () => {
    const targets = active("G3");
    expect(cards(targets, "G4", 1, 1, 90).targets).toBe(targets);
  });
});

describe("assessRound", () => {
  const good = { sessionId: "round-0001", code: "G1", selfAssessment: "good" as const, claudeAgrees: true };

  it("ends an indicative Target's session once there are enough cards", () => {
    const short = cards(active("G1"), "G1", 1, CARDS_PER_SESSION - 1, 95).targets;
    expect(assessRound(short, good, context).targets).toBe(short);

    const enough = cards(short, "G1", CARDS_PER_SESSION, CARDS_PER_SESSION + 1, 95);
    expect(enough.session).toBeNull();
    const done = assessRound(enough.targets, good, context);
    expect(done.session).toMatchObject({ passed: true, indicative: { selfAssessment: "good", claudeAgrees: true, indicator: true } });
    expect(done.targets.active[0]!.open).toBeUndefined();
    expect(assessRound(done.targets, good, context).targets).toBe(done.targets);
  });

  it("does not pass without the evidence", () => {
    const { targets } = cards(active("G1"), "G1", 1, CARDS_PER_SESSION, 30);
    expect(assessRound(targets, good, context).session).toMatchObject({ passed: false, indicative: { indicator: false } });
    expect(assessRound(cards(active("G1"), "G1", 1, CARDS_PER_SESSION, 95).targets, { ...good, claudeAgrees: null }, context).session!.passed).toBe(false);
  });
});

describe("parseCardSubmission", () => {
  it("reads a card and refuses an unknown rung", () => {
    const body = { cardId: "round-0001-1", code: "G3", rung: "minimal-pairs", attempts: [said("G3", 90)] };
    expect(parseCardSubmission(body, catalogue)).toEqual(body);
    expect(() => parseCardSubmission({ ...body, rung: "singing" }, catalogue)).toThrow(/^rung/);
  });
});
