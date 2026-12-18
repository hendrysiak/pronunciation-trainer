import { describe, expect, it } from "vitest";
import {
  attemptFromAzure,
  deriveState,
  detectErrors,
  errorProfile,
  loadCatalogue,
  MIN_OPPORTUNITIES,
  PRIORITY_WEIGHT,
  toRecord,
  type Activity,
  type Attempt,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import realDeploy from "./fixtures/azure-real-deploy.json";

const catalogue = loadCatalogue(catalogueJson);

/** A phoneme as Azure reports it: symbol, accuracy and NBest (symbol → score). */
type P = [phoneme: string, accuracy: number, nbest?: Record<string, number>];

/** A synthetic Azure result in the raw JSON shape, read through the real interpreter. */
function azure(words: { word: string; phonemes: P[]; errorType?: string }[], scores: { prosody?: number; fluency?: number } = {}) {
  const raw = {
    RecognitionStatus: "Success",
    DisplayText: words.map((w) => w.word).join(" "),
    NBest: [
      {
        PronunciationAssessment: {
          AccuracyScore: 80,
          FluencyScore: scores.fluency ?? 90,
          CompletenessScore: 100,
          PronScore: 80,
          ...(scores.prosody === undefined ? {} : { ProsodyScore: scores.prosody }),
        },
        Words: words.map((w) => ({
          Word: w.word,
          PronunciationAssessment: { AccuracyScore: 80, ErrorType: w.errorType ?? "None" },
          Phonemes: w.phonemes.map(([phoneme, accuracy, nbest]) => ({
            Phoneme: phoneme,
            PronunciationAssessment: {
              AccuracyScore: accuracy,
              NBestPhonemes: Object.entries(nbest ?? { [phoneme]: 100 }).map(([Phoneme, Score]) => ({ Phoneme, Score })),
            },
          })),
        })),
      },
    ],
  };
  return attemptFromAzure(raw, words.map((w) => w.word).join(" "));
}

const ok = (...phonemes: string[]): P[] => phonemes.map((p) => [p, 95]);

describe("detectErrors on the hard items", () => {
  it("/ɪ/–/i/: an /i/ heard as /ɪ/ is an error, a clean /ɪ/ is only an opportunity", () => {
    const attempt = azure([
      { word: "sheep", phonemes: [["ʃ", 95], ["i", 70, { ɪ: 92, i: 61 }], ["p", 95]] },
      { word: "ship", phonemes: ok("ʃ", "ɪ", "p") },
    ]);
    expect(detectErrors(catalogue, attempt).G3).toEqual({
      errors: 1,
      opportunities: 2,
      examples: [{ text: "sheep", expected: "i", heard: "ɪ", score: 70 }],
    });
  });

  it("/æ/–/ɛ/ and final devoicing: 'bad' said as 'bet' is one error of each, 'bag' none", () => {
    const attempt = azure([
      { word: "bad", phonemes: [["b", 95], ["æ", 64, { ɛ: 88, æ: 52 }], ["d", 40, { t: 90, d: 35 }]] },
      { word: "bag", phonemes: ok("b", "æ", "g") },
    ]);
    const found = detectErrors(catalogue, attempt);
    expect(found.G4).toMatchObject({ errors: 1, opportunities: 2, examples: [{ text: "bad", expected: "æ", heard: "ɛ" }] });
    expect(found.G2).toMatchObject({ errors: 1, opportunities: 2, examples: [{ text: "bad", expected: "d", heard: "t", score: 40 }] });
  });

  it("final devoicing counts only word-final voiced consonants", () => {
    const attempt = azure([{ word: "dog", phonemes: [["d", 95], ["ɔ", 95], ["g", 95]] }]);
    expect(detectErrors(catalogue, attempt).G2).toMatchObject({ errors: 0, opportunities: 1 });
  });

  it("NURSE: /ɝ/ heard as Polish [ɛr] or [o] is an error even with a passing score", () => {
    const attempt = azure([
      { word: "nurse", phonemes: [["n", 95], ["ɝ", 72, { ɛ: 90, ɝ: 70 }], ["s", 95]] },
      { word: "work", phonemes: [["w", 95], ["ɝ", 85, { ɝ: 95 }], ["k", 95]] },
    ]);
    expect(detectErrors(catalogue, attempt).G5).toEqual({
      errors: 1,
      opportunities: 2,
      examples: [{ text: "nurse", expected: "ɝ", heard: "ɛ", score: 72 }],
    });
  });

  it("a low score is an error even when no other sound stood out", () => {
    const attempt = azure([{ word: "three", phonemes: [["θ", 30, { θ: 100, t: 100 }], ["ɹ", 95], ["i", 95]] }]);
    expect(detectErrors(catalogue, attempt).G11).toMatchObject({ errors: 1, examples: [{ heard: null, score: 30 }] });
  });

  it("reads a real Azure result, where skipped words hold no opportunities", () => {
    const attempt = attemptFromAzure(realDeploy, "I think it takes three minutes to deploy.");
    const found = detectErrors(catalogue, attempt);
    // "I think" was skipped: its /θ/ is not counted; "three" has the only /θ/.
    expect(found.G11).toMatchObject({ errors: 0, opportunities: 1 });
    // "it" /ɪ/ scored 58 (below 60) though Azure's best match was /ɪ/; "deploy" said with a full first vowel.
    expect(found.G3!.examples.map((e) => e.text)).toEqual(["it"]);
    expect(found.G10!.examples).toEqual([{ text: "deploy", expected: "ə", heard: "ɪ", score: 13 }]);
  });
});

describe("detectErrors on indicative items", () => {
  it("a weak-form word said with a full vowel is an R2 error; the last word of an utterance is not counted", () => {
    const attempt = azure([
      { word: "go", phonemes: ok("g", "oʊ") },
      { word: "to", phonemes: [["t", 95], ["ə", 60, { u: 90, ə: 40 }]] },
      { word: "work", phonemes: ok("w", "ɝ", "k") },
      { word: "and", phonemes: [["ə", 95, { ə: 95 }], ["n", 95]] },
      { word: "home", phonemes: ok("h", "oʊ", "m") },
      { word: "to", phonemes: [["t", 95], ["u", 95, { u: 95 }]] },
    ]);
    expect(detectErrors(catalogue, attempt).R2).toEqual({
      errors: 1,
      opportunities: 2,
      examples: [{ text: "to", expected: "tə", heard: "u", score: 60 }],
    });
  });

  it("a word that names an Object property is not a weak-form word", () => {
    const attempt = azure([
      { word: "constructor", phonemes: ok("k", "ə", "n", "s", "t", "ɹ", "ʌ", "k", "t", "ɚ") },
      { word: "toString", phonemes: ok("t", "u") },
      { word: "now", phonemes: ok("n", "aʊ") },
    ]);
    expect(detectErrors(catalogue, attempt).R2).toBeUndefined();
  });

  it("an unexpected pause between a final consonant and a vowel is an M1 error", () => {
    const attempt = azure([
      { word: "find", phonemes: ok("f", "aɪ", "n", "d") },
      { word: "out", phonemes: ok("aʊ", "t"), errorType: "UnexpectedBreak" },
      { word: "it", phonemes: ok("ɪ", "t") },
    ]);
    expect(detectErrors(catalogue, attempt).M1).toEqual({
      errors: 1,
      opportunities: 2,
      examples: [{ text: "find_out", expected: "linked", heard: null, score: null }],
    });
  });

  it("utterance items count only when the Attempt holds their signals", () => {
    const words = ["we", "need", "to", "ship", "it", "now"].map((word) => ({ word, phonemes: ok("ə") }));
    expect(detectErrors(catalogue, azure(words, { prosody: 50 })).R1).toMatchObject({ errors: 1, opportunities: 1 });
    expect(detectErrors(catalogue, azure(words, { prosody: 85, fluency: 85 })).R1).toMatchObject({ errors: 0, opportunities: 1 });
    // I1 needs a passage annotation, which free speech does not have.
    expect(detectErrors(catalogue, azure(words, { prosody: 50 })).I1).toBeUndefined();
    expect(detectErrors(catalogue, azure(words, { prosody: 50 }), { annotations: ["contrastive-stress"] }).I1).toMatchObject({
      errors: 1,
      opportunities: 1,
    });
  });
});

describe("errorProfile", () => {
  const NOW = new Date("2026-12-18T10:00:00Z");
  const sheepOk = azure([{ word: "sheep", phonemes: ok("ʃ", "i", "p") }]);
  const sheepWrong = azure([{ word: "sheep", phonemes: [["ʃ", 95], ["i", 50, { ɪ: 90 }], ["p", 95]] }]);
  const nurseWrong = azure([{ word: "nurse", phonemes: [["n", 95], ["ɝ", 40, { ɔ: 90 }], ["s", 95]] }]);
  let n = 0;
  const rec = (attempt: Attempt, activity: Activity, createdAt: string) =>
    toRecord({ activity, audioSeconds: 2, attempt }, { id: `r${++n}`, learnerId: "learner-1", createdAt: new Date(createdAt) });
  const times = (count: number, attempt: Attempt, activity: Activity, createdAt: string) =>
    Array.from({ length: count }, () => rec(attempt, activity, createdAt));

  it("orders measured items by priority × frequency and lists the rest as not enough data", () => {
    const records = [
      // G3 (high, weight 5): 3 errors in 10 → 0.3 × 5 = 1.5
      ...times(7, sheepOk, "diagnosis", "2026-12-10T09:00:00Z"),
      ...times(3, sheepWrong, "free-practice", "2026-12-17T09:00:00Z"),
      // G5 (high): 10 errors in 10 → 5; also G9 not touched.
      ...times(10, nurseWrong, "diagnosis", "2026-12-18T08:00:00Z"),
    ];
    const profile = errorProfile(catalogue, deriveState("learner-1", records, catalogue), NOW);
    expect(profile.from).toBe("2026-11-21");
    expect(profile.to).toBe("2026-12-18");
    const [first, second, third] = profile.hard;
    expect(first).toMatchObject({ code: "G5", errors: 10, opportunities: 10, frequency: 1, weight: PRIORITY_WEIGHT.high });
    expect(second).toMatchObject({ code: "G3", errors: 3, opportunities: 10, frequency: 0.3 });
    expect(second!.weight).toBeCloseTo(1.5);
    expect(second!.examples).toHaveLength(3);
    // Everything else has no data yet and keeps catalogue order.
    expect(third).toMatchObject({ code: "G2", frequency: null, weight: null, opportunities: 0 });
    expect(profile.hard.every((e) => e.measure === "hard")).toBe(true);
    expect(profile.hard).toHaveLength(11);
  });

  it("shows an item below the opportunity minimum as not enough data", () => {
    const records = times(MIN_OPPORTUNITIES - 1, sheepWrong, "diagnosis", "2026-12-18T08:00:00Z");
    const g3 = errorProfile(catalogue, deriveState("learner-1", records, catalogue), NOW).hard.find((e) => e.code === "G3");
    expect(g3).toMatchObject({ errors: 9, opportunities: 9, frequency: null, weight: null });
  });

  it("never changes for Targeted Practice, Target Checks, word reviews or the scoring test", () => {
    const natural = times(10, sheepOk, "diagnosis", "2026-12-15T08:00:00Z");
    const other = (["targeted-practice", "target-check", "word-review", "scoring-test"] as const).flatMap((activity) =>
      times(20, sheepWrong, activity, "2026-12-16T08:00:00Z"),
    );
    const without = errorProfile(catalogue, deriveState("learner-1", natural, catalogue), NOW);
    const withOther = errorProfile(catalogue, deriveState("learner-1", [...natural, ...other], catalogue), NOW);
    expect(withOther).toEqual(without);
    expect(without.hard.find((e) => e.code === "G3")).toMatchObject({ errors: 0, opportunities: 10, frequency: 0 });
  });

  it("looks only at the last 4 weeks", () => {
    const records = [
      ...times(10, sheepWrong, "diagnosis", "2026-11-20T23:00:00Z"),
      ...times(10, sheepOk, "diagnosis", "2026-11-21T01:00:00Z"),
    ];
    const g3 = errorProfile(catalogue, deriveState("learner-1", records, catalogue), NOW).hard.find((e) => e.code === "G3");
    expect(g3).toMatchObject({ errors: 0, opportunities: 10 });
  });

  it("counts a read chunk's annotations for the utterance items", () => {
    const question = azure([{ word: "ready", phonemes: ok("ɹ", "ɛ", "d", "i") }], { prosody: 40 });
    const records = Array.from({ length: 10 }, (_, i) =>
      toRecord(
        { activity: "diagnosis", audioSeconds: 2, attempt: question, annotations: ["yes-no-question"] },
        { id: `q${i}`, learnerId: "learner-1", createdAt: new Date("2026-12-18T08:00:00Z") },
      ),
    );
    const i2 = errorProfile(catalogue, deriveState("learner-1", records, catalogue), NOW).indicative.find((e) => e.code === "I2");
    expect(i2).toMatchObject({ errors: 10, opportunities: 10, frequency: 1 });
  });

  it("keeps indicative items apart", () => {
    const profile = errorProfile(catalogue, deriveState("learner-1", [], catalogue), NOW);
    expect(profile.indicative.map((e) => e.code)).toEqual(["G1", "I1", "A1", "M1", "R2", "I2", "R1", "M2", "G13"]);
    expect(profile.indicative.every((e) => e.measure === "indicative" && e.frequency === null)).toBe(true);
  });
});
