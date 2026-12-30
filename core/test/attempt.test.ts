import { describe, expect, it } from "vitest";
import {
  attemptFromAzure,
  heardInstead,
  isWeak,
  ScoringError,
  SCHEMA_VERSION,
  weakPhonemes,
} from "../src/index";
import hello from "./fixtures/azure-hello.json";
import realDeploy from "./fixtures/azure-real-deploy.json";
import thinkThree from "./fixtures/azure-think-three.json";

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function reasonOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    if (error instanceof ScoringError) return error.reason;
    throw error;
  }
  return undefined;
}

describe("attemptFromAzure", () => {
  it("turns Microsoft's published result into an Attempt with word and phoneme scores", () => {
    const attempt = attemptFromAzure(hello, "Hello");
    expect(attempt).toMatchObject({
      schemaVersion: SCHEMA_VERSION,
      referenceText: "Hello",
      recognizedText: "Hello.",
      scores: { pronunciation: 100, accuracy: 100, fluency: 100, completeness: 100, prosody: null },
    });
    expect(attempt.words).toHaveLength(1);
    expect(attempt.words[0]).toMatchObject({ word: "hello", accuracy: 99, errorType: "None" });
    expect(attempt.words[0]?.phonemes.map((p) => [p.phoneme, p.accuracy])).toEqual([
      ["h", 98],
      ["ɛ", 47],
      ["l", 100],
      ["oʊ", 100],
    ]);
    expect(attempt.words[0]?.phonemes[1]?.alternatives[0]).toEqual({ phoneme: "ə", score: 100 });
  });

  it("reads a real recording from the phone, with skipped words that have no score", () => {
    const attempt = attemptFromAzure(realDeploy, "I think it takes three minutes to deploy.");
    expect(attempt.scores).toEqual({
      pronunciation: 72,
      accuracy: 58,
      fluency: 99,
      completeness: 62,
      prosody: 83.1,
    });
    expect(attempt.recognizedText).toBe("It takes 3 minutes to deploy.");
    expect(attempt.words.map((w) => [w.word, w.accuracy, w.errorType])).toEqual([
      ["I", 0, "Omission"],
      ["think", 0, "Omission"],
      ["it", 97, "None"],
      ["takes", 61, "None"],
      ["three", 91, "None"],
      ["minutes", 97, "None"],
      ["to", 97, "None"],
      ["deploy", 21, "Mispronunciation"],
    ]);
    expect(attempt.words[4]?.phonemes.map((p) => p.phoneme)).toEqual(["θ", "ɹ", "i"]);
    expect(
      weakPhonemes(attempt).map(({ word, phoneme }) => [word.word, phoneme.phoneme, heardInstead(phoneme)?.phoneme ?? null]),
    ).toEqual([
      ["it", "ɪ", null],
      ["takes", "eɪ", "ɛ"],
      ["takes", "s", null],
      ["deploy", "d", null],
      ["deploy", "ə", "ɪ"],
    ]);
  });

  it("keeps prosody, omitted words and mispronunciations from a sentence", () => {
    const attempt = attemptFromAzure(thinkThree, "I think it takes three minutes");
    expect(attempt.scores.prosody).toBe(71.4);
    expect(attempt.words.map((w) => [w.word, w.errorType])).toEqual([
      ["i", "None"],
      ["think", "Mispronunciation"],
      ["it", "Omission"],
      ["takes", "None"],
      ["three", "None"],
      ["minutes", "None"],
    ]);
    expect(attempt.words[2]?.phonemes).toEqual([]);
  });

  it("accepts the status as a word as well as a number", () => {
    const named = clone(hello) as Record<string, unknown>;
    named.RecognitionStatus = "Success";
    expect(attemptFromAzure(named, "Hello").words).toHaveLength(1);
  });

  it.each([
    ["NoMatch", "no_speech"],
    ["InitialSilenceTimeout", "no_speech"],
    ["BabbleTimeout", "no_speech"],
    ["Error", "failed"],
  ])("refuses a result with status %s", (status, reason) => {
    const raw = clone(hello) as Record<string, unknown>;
    raw.RecognitionStatus = status;
    expect(reasonOf(() => attemptFromAzure(raw, "Hello"))).toBe(reason);
  });

  it("refuses a result in which every word of the sentence was omitted", () => {
    const raw = clone(thinkThree);
    for (const word of raw.NBest[0]!.Words) {
      word.PronunciationAssessment = { AccuracyScore: 0, ErrorType: "Omission" };
    }
    expect(reasonOf(() => attemptFromAzure(raw, "I think it takes three minutes"))).toBe("no_speech");
  });

  it("says what was heard when only other words were said", () => {
    const raw = clone(hello) as unknown as { DisplayText: string; NBest: { Words: Record<string, unknown>[] }[] };
    raw.DisplayText = "Colonial.";
    raw.NBest[0]!.Words = [
      { Word: "colonel", PronunciationAssessment: { AccuracyScore: 0, ErrorType: "Omission" } },
      { Word: "colonial", PronunciationAssessment: { AccuracyScore: 0, ErrorType: "Insertion" } },
    ];
    expect(() => attemptFromAzure(raw, "colonel")).toThrow(expect.objectContaining({ reason: "other_words", heard: "Colonial." }));
  });

  it.each([
    ["nothing", null],
    ["an HTML page", "<html></html>"],
    ["no NBest", { RecognitionStatus: 0 }],
    ["no scores", { RecognitionStatus: 0, NBest: [{ Words: [] }] }],
  ])("refuses %s as malformed, never as a score", (_name, raw) => {
    expect(reasonOf(() => attemptFromAzure(raw, "Hello"))).toBe("malformed");
  });

  it("keeps a skipped or extra word that has no score of its own", () => {
    const raw = clone(thinkThree);
    raw.NBest[0]!.Words.push({ Word: "uh", Offset: 0, Duration: 0, PronunciationAssessment: { ErrorType: "Insertion" } } as never);
    const attempt = attemptFromAzure(raw, "I think it takes three minutes");
    expect(attempt.words.at(-1)).toEqual({ word: "uh", accuracy: 0, errorType: "Insertion", phonemes: [] });
  });

  it("refuses a phoneme without a score", () => {
    const raw = clone(hello);
    delete (raw.NBest[0]!.Words[0]!.Phonemes[1]!.PronunciationAssessment as { AccuracyScore?: number })
      .AccuracyScore;
    expect(reasonOf(() => attemptFromAzure(raw, "Hello"))).toBe("malformed");
  });
});

describe("weak phonemes", () => {
  const attempt = attemptFromAzure(thinkThree, "I think it takes three minutes");

  it("are the phonemes scored below 60, with the word they are in", () => {
    expect(weakPhonemes(attempt).map(({ word, phoneme }) => [word.word, phoneme.phoneme])).toEqual([
      ["think", "θ"],
      ["three", "θ"],
      ["three", "i"],
    ]);
  });

  it("start at 60: a score of 60 is not weak", () => {
    expect(isWeak({ phoneme: "x", accuracy: 59.9, alternatives: [] })).toBe(true);
    expect(isWeak({ phoneme: "x", accuracy: 60, alternatives: [] })).toBe(false);
  });

  it("show the NBest alternative heard instead of the expected sound", () => {
    const [think, three, threeI] = weakPhonemes(attempt).map(({ phoneme }) => heardInstead(phoneme));
    expect(think).toEqual({ phoneme: "f", score: 100 });
    expect(three).toEqual({ phoneme: "t", score: 100 });
    expect(threeI).toEqual({ phoneme: "ɪ", score: 100 });
  });

  it("have no alternative when the expected sound was still the best match", () => {
    expect(
      heardInstead({ phoneme: "ɛ", accuracy: 55, alternatives: [{ phoneme: "ɛ", score: 90 }, { phoneme: "æ", score: 40 }] }),
    ).toBeNull();
    expect(heardInstead({ phoneme: "ɛ", accuracy: 55, alternatives: [] })).toBeNull();
  });

  it("have no alternative when the expected sound ties for best (as /θ/ and /t/ in a real result)", () => {
    expect(
      heardInstead({ phoneme: "θ", accuracy: 55, alternatives: [{ phoneme: "t", score: 100 }, { phoneme: "θ", score: 100 }] }),
    ).toBeNull();
  });
});
