import { describe, expect, it } from "vitest";
import {
  applyDiagnosisUpdate,
  attemptFromAzure,
  carriedFrom,
  deriveState,
  DiagnosisConflict,
  diagnosisProgress,
  diagnosisSummary,
  emptyState,
  freeSpeechSubmissions,
  InvalidSubmission,
  SUBMISSION_LIMITS,
  isResumable,
  loadCatalogue,
  loadPassage,
  loadTopics,
  loadWordList,
  newDiagnosis,
  nextStep,
  noTargets,
  parseDiagnosis,
  parseDiagnosisUpdate,
  parseState,
  planDiagnosis,
  referenceText,
  refreshTargets,
  toRecord,
  withDiagnosis,
  WORDS_PER_RECORDING,
  type Attempt,
  type DiagnosisRecord,
  type DiagnosisUpdate,
  type Detections,
  type LearnerState,
  type Targets,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import passageJson from "../../content/diagnostic-passage.v1.json" with { type: "json" };
import topicsJson from "../../content/free-speech-topics.v1.json" with { type: "json" };
import wordListJson from "../../content/word-list.v1.json" with { type: "json" };
import realDeploy from "./fixtures/azure-real-deploy.json";

const catalogue = loadCatalogue(catalogueJson);
const passage = loadPassage(passageJson, catalogue);
const wordList = loadWordList(wordListJson, catalogue);
const topics = loadTopics(topicsJson);
const texts = { passage, fresh: null };
const START = new Date("2026-12-18T08:00:00Z");
const LATER = new Date("2026-12-18T20:00:00Z");
const NEXT_DAY = new Date("2026-12-19T08:00:00Z");

const plan = planDiagnosis({ passage, fresh: null, wordList, topics, targets: noTargets(), completed: 0, keepRecording: null });
const fresh = () => newDiagnosis(plan, { id: "d1", learnerId: "learner-1", catalogueVersion: catalogue.version, now: START });
const scored: Attempt = attemptFromAzure(realDeploy, "I think it takes three minutes to deploy.");
const attemptOf = (text: string): Attempt => ({ ...scored, referenceText: text });
const submission = (text: string) => ({ activity: "diagnosis", audioSeconds: 5, attempt: attemptOf(text) });

/** The record with every part recorded and the questions answered. */
function finished(): DiagnosisRecord {
  let record = fresh();
  for (let step = nextStep(record); step.kind !== "finish"; step = nextStep(record)) {
    const update: DiagnosisUpdate =
      step.kind === "questions"
        ? { kind: "answers", answers: { repeatRequests: "sometimes", confidence: 3 } }
        : { kind: "part", part: step, attempts: [] };
    record = applyDiagnosisUpdate(record, update, LATER);
  }
  return record;
}

describe("planDiagnosis", () => {
  const measured = wordList.words.filter((w) => !w.reviewOnly);

  it("says every Word List word that is not only for reviews in the first diagnosis, a few words per recording", () => {
    expect(plan.passageVersion).toBe(passage.version);
    expect(plan.chunkCount).toBe(passage.chunks.length);
    expect(plan.wordGroups.flat()).toEqual(measured.map((w) => w.word));
    expect(plan.wordGroups.every((g) => g.length <= WORDS_PER_RECORDING)).toBe(true);
    expect(plan.topic).toEqual(topics.topics[0]);
  });

  it("says only the active Targets' words later, with the next topic", () => {
    const code = wordList.words[0]!.codes[0]!;
    const targets: Targets = { ...noTargets(), active: [{ code, rung: "minimal-pairs", since: START.toISOString(), demoted: false, sessions: [], practised: 0 }] };
    const later = planDiagnosis({ passage, fresh: null, wordList, topics, targets, completed: 1, keepRecording: null });
    const expected = measured.filter((w) => w.codes.includes(code)).map((w) => w.word);
    expect(later.wordGroups.flat()).toEqual(expected);
    expect(expected.length).toBeLessThan(measured.length);
    expect(later.topic).toEqual(topics.topics[1]);
  });
});

describe("a diagnosis record", () => {
  it("goes through passage chunks, words, free speech and the questions, in that order", () => {
    let record = fresh();
    expect(nextStep(record)).toEqual({ kind: "chunk", index: 0 });
    expect(diagnosisProgress(record)).toEqual({ done: 0, total: plan.chunkCount + plan.wordGroups.length + 2 });
    for (let index = 0; index < plan.chunkCount; index++) {
      record = applyDiagnosisUpdate(record, { kind: "part", part: { kind: "chunk", index }, attempts: [] }, LATER);
    }
    expect(nextStep(record)).toEqual({ kind: "words", index: 0 });
    const done = finished();
    expect(nextStep(done)).toEqual({ kind: "finish" });
    expect(diagnosisProgress(done).done).toBe(diagnosisProgress(done).total);
  });

  it("resumes at the next unfinished part, even if parts were done out of order", () => {
    let record = fresh();
    record = applyDiagnosisUpdate(record, { kind: "part", part: { kind: "chunk", index: 1 }, attempts: [] }, LATER);
    expect(nextStep(record)).toEqual({ kind: "chunk", index: 0 });
    record = applyDiagnosisUpdate(record, { kind: "part", part: { kind: "chunk", index: 0 }, attempts: [] }, LATER);
    expect(nextStep(record)).toEqual({ kind: "chunk", index: 2 });
  });

  it("refuses a part recorded twice, so its Attempts are not counted twice", () => {
    const update: DiagnosisUpdate = { kind: "part", part: { kind: "chunk", index: 0 }, attempts: [] };
    const record = applyDiagnosisUpdate(fresh(), update, LATER);
    expect(() => applyDiagnosisUpdate(record, update, LATER)).toThrow(new DiagnosisConflict("already_done"));
  });

  it("completes only when every part is done and both questions are answered", () => {
    expect(() => applyDiagnosisUpdate(fresh(), { kind: "complete" }, LATER)).toThrow(new DiagnosisConflict("incomplete"));
    const done = applyDiagnosisUpdate(finished(), { kind: "complete" }, LATER);
    expect(done.completedAt).toBe(LATER.toISOString());
    expect(() => applyDiagnosisUpdate(done, { kind: "complete" }, LATER)).toThrow(new DiagnosisConflict("completed"));
  });

  it("can be resumed the same day only", () => {
    expect(isResumable(fresh(), LATER)).toBe(true);
    expect(isResumable(fresh(), NEXT_DAY)).toBe(false);
    const update: DiagnosisUpdate = { kind: "part", part: { kind: "chunk", index: 0 }, attempts: [] };
    expect(() => applyDiagnosisUpdate(fresh(), update, NEXT_DAY)).toThrow(new DiagnosisConflict("expired"));
  });

  it("is read back as stored", () => {
    const done = applyDiagnosisUpdate(finished(), { kind: "complete" }, LATER);
    expect(parseDiagnosis(JSON.parse(JSON.stringify(done)))).toEqual(done);
    expect(parseDiagnosis({ ...done, extra: 1 })).toBeNull();
    expect(parseDiagnosis({ ...done, answers: { repeatRequests: "always", confidence: 3 } })).toBeNull();
  });
});

describe("parseDiagnosisUpdate", () => {
  const record = fresh();
  const path = (fn: () => unknown) => {
    try {
      fn();
    } catch (error) {
      if (error instanceof InvalidSubmission) return error.path;
      throw error;
    }
    return undefined;
  };

  it("takes one Attempt of the chunk's own text and adds the chunk's annotations from the passage", () => {
    const index = passage.chunks.findIndex((c) => c.annotations.length > 0);
    const text = passage.chunks[index]!.text;
    const update = parseDiagnosisUpdate({ part: { kind: "chunk", index }, attempts: [submission(text)] }, record, texts);
    expect(update).toEqual({
      kind: "part",
      part: { kind: "chunk", index },
      attempts: [{ ...submission(text), annotations: passage.chunks[index]!.annotations.map((a) => a.type) }],
    });
  });

  it("ignores annotations the app sends", () => {
    const index = passage.chunks.findIndex((c) => c.annotations.length === 0);
    const text = passage.chunks[index]!.text;
    const update = parseDiagnosisUpdate(
      { part: { kind: "chunk", index }, attempts: [{ ...submission(text), annotations: ["yes-no-question"] }] },
      record,
      texts,
    );
    expect(update).toMatchObject({ attempts: [submission(text)] });
  });

  it("takes a word group as its words read in one recording", () => {
    const text = referenceText({ kind: "words", index: 0 }, plan, texts);
    expect(text).toBe(`${plan.wordGroups[0]!.join(", ")}.`);
    expect(parseDiagnosisUpdate({ part: { kind: "words", index: 0 }, attempts: [submission(text)] }, record, texts)).toMatchObject({
      kind: "part",
    });
  });

  it("takes several unscripted Attempts for free speech", () => {
    const update = parseDiagnosisUpdate(
      { part: { kind: "free-speech" }, attempts: [submission("We shipped it."), submission("Then it broke.")] },
      record,
      texts,
    );
    expect(update).toMatchObject({ kind: "part", part: { kind: "free-speech" } });
    expect((update as { attempts: unknown[] }).attempts).toHaveLength(2);
  });

  it("refuses the wrong text, a missing part, another activity and extra fields", () => {
    expect(path(() => parseDiagnosisUpdate({ part: { kind: "chunk", index: 0 }, attempts: [submission("Hello.")] }, record, texts))).toBe(
      "attempts[0].attempt.referenceText",
    );
    expect(path(() => parseDiagnosisUpdate({ part: { kind: "chunk", index: 99 }, attempts: [submission("x")] }, record, texts))).toBe(
      "part.index",
    );
    const text = passage.chunks[0]!.text;
    expect(
      path(() =>
        parseDiagnosisUpdate({ part: { kind: "chunk", index: 0 }, attempts: [{ ...submission(text), activity: "free-practice" }] }, record, texts),
      ),
    ).toBe("attempts[0].activity");
    expect(
      path(() => parseDiagnosisUpdate({ part: { kind: "chunk", index: 0 }, attempts: [submission(text), submission(text)] }, record, texts)),
    ).toBe("attempts");
    expect(path(() => parseDiagnosisUpdate({ complete: true, answers: {} }, record, texts))).toBe("body");
  });

  it("reads the two practice answers", () => {
    expect(parseDiagnosisUpdate({ answers: { repeatRequests: "rarely", confidence: 4 } }, record, texts)).toEqual({
      kind: "answers",
      answers: { repeatRequests: "rarely", confidence: 4 },
    });
    expect(path(() => parseDiagnosisUpdate({ answers: { repeatRequests: "rarely", confidence: 6 } }, record, texts))).toBe(
      "answers.confidence",
    );
  });
});

describe("Targets in the derived state", () => {
  const code = catalogue.items.find((i) => i.measure === "hard")!.code;
  /** A state with one day where `code` was wrong 5 times out of 20. */
  function stateWithErrors(): LearnerState {
    const items: Detections = { [code]: { errors: 5, opportunities: 20, examples: [] } };
    return {
      ...emptyState("learner-1", catalogue),
      days: { "2026-12-18": { attempts: 1, audioSeconds: 5, lastAt: LATER.toISOString(), items } },
    };
  }

  it("are not picked before the first diagnosis is completed", () => {
    const open = withDiagnosis(stateWithErrors(), diagnosisSummary(fresh(), null));
    expect(refreshTargets(open, catalogue, LATER).targets.active).toEqual([]);
  });

  it("are picked from the profile once a diagnosis is completed", () => {
    const done = applyDiagnosisUpdate(finished(), { kind: "complete" }, LATER);
    const state = refreshTargets(withDiagnosis(stateWithErrors(), diagnosisSummary(done, { items: {}, fresh: {} })), catalogue, LATER);
    expect(state.targets.active.map((t) => t.code)).toEqual([code]);
  });

  it("are stored with the state and carried over when it is rebuilt", () => {
    const done = applyDiagnosisUpdate(finished(), { kind: "complete" }, LATER);
    const state = refreshTargets(withDiagnosis(stateWithErrors(), diagnosisSummary(done, { items: {}, fresh: {} })), catalogue, LATER);
    const stored = JSON.parse(JSON.stringify({ ...state, settings: { thresholds: { [code]: 75 } } })) as unknown;
    const parsed = parseState(stored, catalogue)!;
    expect(parsed.targets).toEqual(state.targets);
    expect(parsed.diagnoses).toEqual(state.diagnoses);
    expect(parsed.settings).toEqual({ thresholds: { [code]: 75 }, keepRecordings: true });
    const rebuilt = deriveState("learner-1", [], catalogue, carriedFrom(stored, catalogue));
    expect(rebuilt.targets).toEqual(state.targets);
    expect(rebuilt.settings.thresholds[code]).toBe(75);
  });

  it("drop only an unreadable diagnosis entry, keeping the rest", () => {
    const good = diagnosisSummary(fresh(), null);
    const stored = { ...emptyState("learner-1", catalogue), diagnoses: [good, { id: "bad", createdAt: "not a date" }] };
    expect(parseState(JSON.parse(JSON.stringify(stored)), catalogue)!.diagnoses).toEqual([good]);
  });

  it("start empty when reading a state written before they existed", () => {
    const { diagnoses: _d, targets: _t, settings: _s, ...old } = emptyState("learner-1", catalogue);
    expect(parseState(old, catalogue)).toEqual(emptyState("learner-1", catalogue));
  });

  it("keeps the diagnosis id on its Attempts", () => {
    const record = toRecord(submission("x") as never, { id: "a1", learnerId: "learner-1", createdAt: START, diagnosisId: "d1" });
    expect(record.diagnosisId).toBe("d1");
  });
});

describe("freeSpeechSubmissions", () => {
  const segment = (text: string, pronunciation: number) => ({
    attempt: { ...scored, referenceText: "", recognizedText: text, scores: { ...scored.scores, pronunciation } },
    audioSeconds: 6,
  });

  it("makes one unscripted diagnosis Attempt per segment, with the transcript as the reference", () => {
    const out = freeSpeechSubmissions([segment("We shipped it.", 80), segment("It broke.", 60)]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ activity: "diagnosis", audioSeconds: 6, attempt: { referenceText: "We shipped it." } });
  });

  it("joins neighbouring segments when there are more than one request takes", () => {
    const many = Array.from({ length: 30 }, (_, i) => segment(`Part ${i}.`, i % 2 === 0 ? 80 : 60));
    const out = freeSpeechSubmissions(many);
    expect(out.length).toBeLessThanOrEqual(SUBMISSION_LIMITS.attemptsPerRequest);
    expect(out[0]!.attempt.recognizedText).toBe("Part 0. Part 1.");
    expect(out[0]!.attempt.referenceText).toBe("Part 0. Part 1.");
    expect(out[0]!.attempt.scores.pronunciation).toBe(70);
    expect(out[0]!.attempt.words).toHaveLength(scored.words.length * 2);
    expect(out[0]!.audioSeconds).toBe(12);
    expect(out.flatMap((o) => o.attempt.words)).toHaveLength(scored.words.length * 30);
  });
});
