import { describe, expect, it } from "vitest";
import {
  CARDS_PER_SESSION,
  cardScore,
  cardText,
  ContentError,
  InvalidSubmission,
  loadCatalogue,
  loadExerciseSets,
  loadLexicon,
  parsePracticeSubmission,
  practiceCards,
  practiceSubmission,
  SESSION_CARDS,
  SCHEMA_VERSION,
  scoreSession,
  sessionCards,
  targetScore,
  type Annotation,
  type Attempt,
  type AttemptSubmission,
  type PracticeSubmission,
  type WordScore,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import setsJson from "../../content/exercise-sets.v1.json" with { type: "json" };
import lexiconJson from "../../content/lexicon/lexicon.v1.json" with { type: "json" };

const catalogue = loadCatalogue(catalogueJson);
const sets = loadExerciseSets(setsJson, catalogue);
const lexicon = loadLexicon(lexiconJson);
const NOW = new Date("2026-12-22T10:00:00Z");
const item = (code: string) => catalogue.items.find((i) => i.code === code)!;

/** A word with each phoneme at the given accuracy (default 95). */
function word(text: string, phonemes: [string, number?][]): WordScore {
  return {
    word: text,
    accuracy: 90,
    errorType: "None",
    phonemes: phonemes.map(([phoneme, accuracy = 95]) => ({ phoneme, accuracy, alternatives: [] })),
  };
}

function attempt(words: WordScore[], prosody: number | null = null): Attempt {
  const text = words.map((w) => w.word).join(" ");
  return {
    schemaVersion: SCHEMA_VERSION,
    referenceText: text,
    recognizedText: text,
    scores: { pronunciation: 90, accuracy: 90, fluency: 90, completeness: 100, prosody },
    words,
  };
}

const practice = (a: Attempt): AttemptSubmission => ({ activity: "targeted-practice", audioSeconds: 3, attempt: a });

/** "ship sheep" with /ɪ/ and /i/ at the given accuracies. */
const shipSheep = (ih: number, ee: number) =>
  attempt([word("ship", [["ʃ"], ["ɪ", ih], ["p"]]), word("sheep", [["ʃ"], ["i", ee], ["p"]])]);

function submission(code: string, attempts: Attempt[], extra: Partial<PracticeSubmission> = {}): PracticeSubmission {
  return { sessionId: "session-0001", code, attempts: attempts.map(practice), selfAssessment: null, claudeAgrees: null, ...extra };
}

describe("exercise sets v1", () => {
  it("has enough minimal pairs for every hard item, schwa included", () => {
    for (const i of catalogue.items.filter((x) => x.measure === "hard")) {
      expect(sets.items[i.code]?.minimalPairs.length, i.code).toBeGreaterThanOrEqual(6);
    }
    expect(sets.items.G10!.minimalPairs.length).toBeGreaterThan(0);
  });

  it("refuses an unknown code, a pair of one word, a missing item, and an item short of pairs or sentences", () => {
    const bad = JSON.parse(JSON.stringify(setsJson)) as { items: Record<string, { minimalPairs: { a: { word: string }; b: { word: string } }[]; sentences: unknown[] }> };
    bad.items.X9 = bad.items.G1!;
    bad.items.G3!.minimalPairs[0]!.b.word = "ship";
    bad.items.G4!.minimalPairs = bad.items.G4!.minimalPairs.slice(0, 2);
    bad.items.G5!.sentences = bad.items.G5!.sentences.slice(0, 1);
    delete bad.items.R1;
    let problems: readonly string[] = [];
    try {
      loadExerciseSets(bad, catalogue);
    } catch (e) {
      problems = (e as ContentError).problems;
    }
    expect([...problems].sort()).toEqual([
      'exerciseSets.items.G3.minimalPairs[0]: pairs "ship" with itself',
      "exerciseSets.items.G4: a hard item needs at least 6 minimal pairs, has 2",
      "exerciseSets.items.G5.sentences: must have at least 6 items",
      "exerciseSets.items.R1: is missing",
      "exerciseSets.items.X9: X9 is not in Error Catalogue v1",
    ]);
  });
});

describe("practiceCards", () => {
  it("gives a hard item its exercise-set pairs, then the catalogue's own pairs not already in them", () => {
    const cards = practiceCards(catalogue, sets, "G3");
    expect(cards[0]).toEqual({ kind: "pair", a: { word: "ship", ipa: "ʃɪp" }, b: { word: "sheep", ipa: "ʃip" } });
    const words = cards.map((c) => (c.kind === "pair" ? `${c.a.word}/${c.b.word}` : c.text));
    expect(new Set(words).size).toBe(words.length);
    for (const p of item("G3").minimalPairs) expect(words).toContain(`${p.a.word}/${p.b.word}`);
  });

  it("gives an item without pairs its examples as phrases, leaving out counter-examples", () => {
    const cards = practiceCards(catalogue, sets, "I1");
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((c) => c.kind === "phrase")).toBe(true);
    const counter = item("I1").examples.filter((e) => e.counterExample).map((e) => e.text);
    expect(cards.some((c) => c.kind === "phrase" && counter.includes(c.text))).toBe(false);
  });

  it("gives each rung its own cards, and free response none", () => {
    expect(practiceCards(catalogue, sets, "G3", "reading-aloud")[0]).toEqual({ kind: "phrase", ...sets.items.G3!.sentences[0] });
    expect(practiceCards(catalogue, sets, "I2", "shadowing")[0]).toMatchObject({ kind: "shadow", annotations: [{ type: "yes-no-question" }] });
    expect(practiceCards(catalogue, sets, "G3", "free-response")).toEqual([]);
    expect(sets.items.G3!.prompts.length).toBeGreaterThanOrEqual(SESSION_CARDS["free-response"]);
  });

  it("goes round the set from one session to the next", () => {
    const cards = practiceCards(catalogue, sets, "G3");
    const first = sessionCards(cards, 0);
    const second = sessionCards(cards, 1);
    expect(first).toHaveLength(CARDS_PER_SESSION);
    expect(second[0]).toBe(cards[CARDS_PER_SESSION % cards.length]);
    expect(sessionCards([], 3)).toEqual([]);
  });

  it("reads a pair as its two words, and a phrase without its stress capitals", () => {
    expect(cardText({ kind: "pair", a: { word: "ship", ipa: "ʃɪp" }, b: { word: "sheep", ipa: "ʃip" } })).toBe("ship sheep");
    expect(cardText({ kind: "phrase", text: "I said TUESDAY" })).toBe("I said tuesday");
  });
});

describe("targetScore", () => {
  it("averages the accuracy of the item's phonemes only", () => {
    expect(targetScore(item("G3"), [shipSheep(70, 90), shipSheep(80, 100)], lexicon)).toBe(85);
  });

  it("is null when the Attempts hold none of the item's phonemes, or the item is not phoneme-based", () => {
    expect(targetScore(item("G4"), [shipSheep(70, 90)], lexicon)).toBeNull();
    expect(targetScore(item("I1"), [shipSheep(70, 90)], lexicon)).toBeNull();
  });

  it("skips omitted words", () => {
    const a = shipSheep(40, 90);
    a.words[0]!.errorType = "Omission";
    expect(targetScore(item("G3"), [a], lexicon)).toBe(90);
  });
});

describe("cardScore", () => {
  it("is the item's sounds, a hint for an item without sounds, and accuracy for a word", () => {
    const a = { ...shipSheep(70, 90), scores: { pronunciation: 75, accuracy: 88, fluency: 70, completeness: 100, prosody: 60 } };
    expect(cardScore(item("G3"), [a], lexicon)).toBe(80);
    expect(cardScore(item("G4"), [a], lexicon)).toBeNull();
    expect(cardScore(item("I1"), [a], lexicon)).toBe(75);
    expect(cardScore(null, [a])).toBe(88);
  });
});

describe("practiceSubmission", () => {
  const scored = { attempt: attempt([word("hello", [["h"], ["ə"], ["l"], ["oʊ"]])], 90), audioSeconds: 2 };
  const annotated = (code: string, annotations?: Annotation[]) => practiceSubmission(item(code), scored, annotations).annotations;

  it("sends a card's own annotations", () => {
    expect(annotated("I2", [{ type: "list", at: "hello" }])).toEqual(["list"]);
  });

  it("gives an item found only through annotations one on every recording, and others none", () => {
    expect(annotated("I1")).toEqual(["nuclear-stress"]);
    expect(annotated("R1")).toBeUndefined();
    expect(annotated("G3")).toBeUndefined();
  });

  it("lets a session on such an item pass, on every rung", () => {
    const s = scoreSession(
      catalogue,
      { sessionId: "session-0001", code: "I1", attempts: [practiceSubmission(item("I1"), scored)], selfAssessment: "good", claudeAgrees: true },
      { rung: "free-response", threshold: 80, lexicon, now: NOW },
    );
    expect(s).toMatchObject({ passed: true, indicative: { indicator: true } });
  });
});

describe("scoreSession", () => {
  const options = { rung: "minimal-pairs" as const, threshold: 80, lexicon, now: NOW };

  it("passes a hard item when its average phoneme score reaches the threshold", () => {
    expect(scoreSession(catalogue, submission("G3", [shipSheep(80, 80)]), options)).toEqual({
      id: "session-0001",
      at: NOW.toISOString(),
      rung: "minimal-pairs",
      score: 80,
      passed: true,
    });
    expect(scoreSession(catalogue, submission("G3", [shipSheep(70, 88)]), options)).toMatchObject({ score: 79, passed: false });
    expect(scoreSession(catalogue, submission("G3", [shipSheep(70, 88)]), { ...options, threshold: 75 }).passed).toBe(true);
  });

  it("fails a hard item with nothing to score", () => {
    expect(scoreSession(catalogue, submission("G4", [shipSheep(90, 90)]), options)).toMatchObject({ score: null, passed: false });
  });

  describe("the indicative rule", () => {
    // G1, aspiration: an indicative item whose detector reads /p t k/ scores.
    const pin = (p: number) => attempt([word("pin", [["p", p], ["ɪ"], ["n"]]), word("tie", [["t", p], ["aɪ"]])]);
    const good = { selfAssessment: "good" as const, claudeAgrees: true };

    it("passes with good self-assessment, Claude agreeing and a supporting indicator", () => {
      const s = scoreSession(catalogue, submission("G1", [pin(95)], good), options);
      expect(s).toMatchObject({ passed: true, indicative: { selfAssessment: "good", claudeAgrees: true, indicator: true } });
    });

    it("fails when any one of the three is missing", () => {
      expect(scoreSession(catalogue, submission("G1", [pin(95)], { ...good, selfAssessment: "ok" }), options).passed).toBe(false);
      expect(scoreSession(catalogue, submission("G1", [pin(95)], { ...good, claudeAgrees: false }), options).passed).toBe(false);
      expect(scoreSession(catalogue, submission("G1", [pin(95)], { ...good, claudeAgrees: null }), options).passed).toBe(false);
      const weak = scoreSession(catalogue, submission("G1", [pin(30)], good), options);
      expect(weak).toMatchObject({ passed: false, indicative: { indicator: false } });
    });

    it("has no supporting indicator when the session gave the detector nothing to read", () => {
      const s = scoreSession(catalogue, submission("I1", [attempt([word("hello", [["h"], ["ə"], ["l"], ["oʊ"]])], 90)], good), options);
      expect(s).toMatchObject({ score: null, passed: false, indicative: { indicator: false } });
    });
  });
});

describe("parsePracticeSubmission", () => {
  const body = () => ({ sessionId: "session-0001", code: "G3", attempts: [practice(shipSheep(80, 80))] });

  it("reads a session of Targeted Practice Attempts", () => {
    expect(parsePracticeSubmission(body(), catalogue)).toEqual({ ...body(), selfAssessment: null, claudeAgrees: null });
    expect(parsePracticeSubmission({ ...body(), selfAssessment: "good", claudeAgrees: false }, catalogue)).toMatchObject({
      selfAssessment: "good",
      claudeAgrees: false,
    });
  });

  it("refuses other activities, unknown codes or fields, and a bad session id", () => {
    const refuse = (value: unknown, path: RegExp) => {
      expect(() => parsePracticeSubmission(value, catalogue)).toThrow(InvalidSubmission);
      expect(() => parsePracticeSubmission(value, catalogue)).toThrow(path);
    };
    refuse({ ...body(), attempts: [{ ...practice(shipSheep(80, 80)), activity: "diagnosis" }] }, /attempts\[0\]\.activity/);
    refuse({ ...body(), code: "X1" }, /^code/);
    refuse({ ...body(), audio: "..." }, /body\.audio/);
    refuse({ ...body(), sessionId: "../../etc" }, /^sessionId/);
    refuse({ ...body(), selfAssessment: "great" }, /^selfAssessment/);
    refuse({ ...body(), attempts: [] }, /attempts/);
  });
});
