import { describe, expect, it } from "vitest";
import {
  attemptCount,
  deriveState,
  diagnosisResults,
  diagnosisSummary,
  newDiagnosis,
  parseRecord,
  planDiagnosis,
  toRecord,
  type AttemptRecord,
  type Catalogue,
  type LearnerState,
} from "@pronunciation-trainer/core";
import { attemptsPath, createDataStore, diagnosisPath, PRACTICE_DAYS, RECOUNT_STEP } from "../src/data-store";
import { catalogue, content, MemoryStorage } from "./helpers";

const NOW = new Date("2026-12-22T18:00:00.000Z");
const DAYS = ["2026-07-01", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22"];
/** The next version of the catalogue: one item is gone. */
const nextCatalogue: Catalogue = { ...catalogue, version: catalogue.version + 1, items: catalogue.items.filter((i) => i.code !== "G12") };

let count = 0;
/** "think" said with /t/: a G11 error. */
function record(day: string, more: Partial<AttemptRecord> = {}): AttemptRecord {
  const word = {
    word: "think",
    accuracy: 70,
    errorType: "Mispronunciation" as const,
    phonemes: [
      { phoneme: "θ", accuracy: 40, alternatives: [{ phoneme: "t", score: 80 }, { phoneme: "θ", score: 30 }] },
      { phoneme: "ɪ", accuracy: 95, alternatives: [] },
      { phoneme: "ŋ", accuracy: 90, alternatives: [] },
      { phoneme: "k", accuracy: 92, alternatives: [] },
    ],
  };
  const attempt = {
    schemaVersion: 1 as const,
    referenceText: "Think.",
    recognizedText: "Think.",
    scores: { pronunciation: 72, accuracy: 70, fluency: 90, completeness: 100, prosody: null },
    words: [word],
  };
  const n = ++count;
  const createdAt = new Date(Date.parse(`${day}T08:00:00Z`) + n * 1000);
  return { ...toRecord({ activity: "free-practice", audioSeconds: 4, attempt }, { id: `r-${n}`, learnerId: "learner-1", createdAt }), ...more };
}

const store = (storage: MemoryStorage, use: Catalogue = catalogue) =>
  createDataStore(storage, "learner-1", { catalogue: use, sleep: async () => {}, now: () => NOW });

/** Days of practice and a completed diagnosis on the 20th, stored as the Worker would. */
async function history(perDay = 3) {
  const storage = new MemoryStorage();
  // Any use of the archive fails the test: it holds the whole repo.
  storage.readFolder = async () => {
    throw new Error("downloaded the whole repo");
  };
  const plan = planDiagnosis({ passage: content.passage, fresh: null, wordList: content.wordList, topics: content.topics, targets: { active: [], demoted: [], consolidating: [], mastered: [], checks: [] }, completed: 0, keepRecording: null });
  const at = "2026-12-20T10:00:00.000Z";
  const diagnosis = { ...newDiagnosis(plan, { id: "diagnosis-1", learnerId: "learner-1", catalogueVersion: 1, now: new Date(at) }), completedAt: at };
  const data = store(storage);
  for (const day of DAYS) await data.appendAttempts(Array.from({ length: perDay }, () => record(day)));
  await data.appendAttempts([record("2026-12-20", { activity: "diagnosis", diagnosisId: diagnosis.id, part: "chunk-0" })]);
  await data.writeDiagnosis(diagnosis, null);
  await data.listDiagnosis(diagnosis);
  return { storage, diagnosis };
}

const stored = (storage: MemoryStorage) => JSON.parse(storage.files.get("state.json")!.content) as LearnerState;
const recordsOf = (storage: MemoryStorage) =>
  [...storage.files].flatMap(([path, f]) => (path.startsWith("attempts/") ? f.content.split("\n").filter(Boolean).map((l) => parseRecord(JSON.parse(l))) : []));

/** Asks for steps as the app does, a new store for each, until nothing is left. */
async function finish(storage: MemoryStorage, use: Catalogue = catalogue): Promise<number> {
  for (let steps = 1; steps <= 100; steps++) if (!(await store(storage, use).recount()).recount) return steps;
  throw new Error("the recount does not end");
}

/** The days a state counted from all records at once has. */
const wholeDays = (storage: MemoryStorage, use: Catalogue) => deriveState("learner-1", recordsOf(storage), use).days;

describe("a state counted with another Error Catalogue", () => {
  it("is counted again step by step, to the same numbers as all records at once", async () => {
    const { storage, diagnosis } = await history();
    const before = stored(storage);
    const files = new Map([...storage.files].filter(([path]) => path !== "state.json"));
    await finish(storage, nextCatalogue);
    const after = stored(storage);
    expect(after.catalogueVersion).toBe(nextCatalogue.version);
    expect(after.recount).toBeUndefined();
    expect(after.days).toEqual(wholeDays(storage, nextCatalogue));
    const attempts = recordsOf(storage).filter((r) => r.diagnosisId === diagnosis.id);
    expect(after.diagnoses).toEqual([diagnosisSummary(diagnosis, diagnosisResults(attempts, nextCatalogue))]);
    expect(after.settings).toEqual(before.settings);
    expect(after.targets.active.map((t) => t.code)).toEqual(before.targets.active.map((t) => t.code));
    // Nothing but the state is written.
    expect(new Map([...storage.files].filter(([path]) => path !== "state.json"))).toEqual(files);
  });

  it("keeps its numbers, Targets and settings while days are still to be counted", async () => {
    const { storage } = await history();
    const before = stored(storage);
    const state = await store(storage, nextCatalogue).readState();
    expect(state.recount).toMatchObject({ days: ["2026-12-22", "2026-12-21", "2026-12-20", "2026-12-19"], diagnoses: ["diagnosis-1"] });
    expect(attemptCount(state)).toBe(attemptCount(before));
    expect(state.days["2026-12-21"]!.items.G11).toEqual(before.days["2026-12-21"]!.items.G11);
    expect(state.targets).toEqual(before.targets);
  });

  it("counts practice done meanwhile exactly once, whichever write comes first", async () => {
    const { storage } = await history();
    await store(storage, nextCatalogue).recount(); // the diagnosis
    await store(storage, nextCatalogue).appendAttempts([record("2026-12-22")]);
    // The next one is stored after a step has read the day file, and before it writes the state.
    let raced: Promise<unknown> | undefined;
    const write = storage.write.bind(storage);
    storage.write = async (path, text, sha) => {
      if (path === "state.json" && !raced) {
        raced = store(storage, nextCatalogue).appendAttempts([record("2026-12-22")]);
        await raced;
      }
      return write(path, text, sha);
    };
    const step = await store(storage, nextCatalogue).recount();
    expect(step.recount).toBeDefined();
    await finish(storage, nextCatalogue);
    await store(storage, nextCatalogue).appendAttempts([record("2026-12-22")]);
    expect(stored(storage).days["2026-12-22"]!.attempts).toBe(6);
    expect(stored(storage).days).toEqual(wholeDays(storage, nextCatalogue));
  });
});

describe("a day file too long for one step", () => {
  it("is counted in parts, an unreadable line skipped, and never more than a step's worth at once", async () => {
    const { storage } = await history();
    const line = () => JSON.stringify(record("2026-12-21"));
    const perStep = Math.ceil(RECOUNT_STEP.characters / line().length);
    const path = attemptsPath("2026-12-21");
    storage.put(path, `not json\n${Array.from({ length: perStep * 3 }, line).join("\n")}\n`);
    const steps = await finish(storage, nextCatalogue);
    expect(steps).toBeGreaterThan(3);
    const day = stored(storage).days["2026-12-21"]!;
    expect(day.attempts).toBe(perStep * 3);
    expect(day.items.G11).toMatchObject({ errors: perStep * 3, opportunities: perStep * 3 });
  });
});

describe("a lost state", () => {
  it("comes back from the records, without downloading the repo", async () => {
    const { storage } = await history();
    const before = stored(storage);
    storage.files.delete("state.json");
    await finish(storage);
    const after = stored(storage);
    expect(after.days).toEqual(before.days);
    expect(after.diagnoses).toEqual(before.diagnoses);
    // The settings are lost, and with them a possible opt-out.
    expect(after.settings.keepRecordings).toBe(false);
    expect(after.targets.active.map((t) => t.code)).toEqual(before.targets.active.map((t) => t.code));
  });

  it("picks no Targets and stores no streak from half of the days", async () => {
    const { storage } = await history();
    storage.files.delete("state.json");
    expect((await store(storage).recount()).targets.active).toEqual([]);
    await expect(store(storage).updatePracticeDays((d) => d)).rejects.toThrow("still being counted");
    expect(storage.files.has(PRACTICE_DAYS)).toBe(false);
    await finish(storage);
    await store(storage).updatePracticeDays((d) => d);
    expect(storage.files.has(PRACTICE_DAYS)).toBe(true);
  });

  it("is not replaced by an empty one when the records cannot be listed", async () => {
    const { storage } = await history();
    storage.put("state.json", "broken");
    storage.list = async () => {
      throw new Error("GitHub list: HTTP 404");
    };
    await expect(store(storage).recount()).rejects.toThrow("HTTP 404");
    expect(storage.files.get("state.json")!.content).toBe("broken");
  });
});

describe("a recount", () => {
  it("keeps a listed diagnosis whose record does not read, and drops one there is nothing of", async () => {
    const { storage } = await history();
    const before = stored(storage);
    storage.put(diagnosisPath("diagnosis-1"), "broken");
    storage.put(diagnosisPath("diagnosis-2"), "broken");
    await store(storage).rebuildState();
    await finish(storage);
    expect(stored(storage).diagnoses).toEqual(before.diagnoses);
  });

  it("leaves the stored state alone when a file cannot be read, and goes on later", async () => {
    const { storage } = await history();
    const before = storage.files.get("state.json")!.content;
    const read = storage.read.bind(storage);
    storage.read = async (path) => {
      if (path !== "state.json") throw new Error("GitHub 502");
      return read(path);
    };
    expect((await store(storage, nextCatalogue).recount()).recount).toBeDefined();
    expect(storage.files.get("state.json")!.content).toBe(before);
    storage.read = read;
    await finish(storage, nextCatalogue);
    expect(stored(storage).days).toEqual(wholeDays(storage, nextCatalogue));
  });
});
