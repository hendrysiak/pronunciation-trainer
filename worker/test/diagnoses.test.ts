import { describe, expect, it } from "vitest";
import {
  emptyState,
  nextStep,
  parseRecord,
  referenceText,
  type Attempt,
  type DiagnosisRecord,
  type DiagnosisResponse,
  type LearnerState,
  type StateResponse,
} from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { attemptsPath, createDataStore, diagnosisPath } from "../src/data-store";
import { API, asOwner, baseDeps, catalogue, config, content, get, MemoryStorage } from "./helpers";

const MORNING = new Date("2026-12-18T08:00:00.000Z");
const EVENING = new Date("2026-12-18T20:00:00.000Z");
const NEXT_DAY = new Date("2026-12-19T08:00:00.000Z");

const attemptOf = (referenceText: string): Attempt => ({
  schemaVersion: 1,
  referenceText,
  recognizedText: referenceText,
  scores: { pronunciation: 72, accuracy: 70, fluency: 90, completeness: 100, prosody: null },
  words: [
    {
      word: "think",
      accuracy: 70,
      errorType: "Mispronunciation",
      phonemes: [
        { phoneme: "θ", accuracy: 40, alternatives: [{ phoneme: "t", score: 80 }] },
        { phoneme: "ɪ", accuracy: 95, alternatives: [] },
        { phoneme: "ŋ", accuracy: 90, alternatives: [] },
        { phoneme: "k", accuracy: 92, alternatives: [] },
      ],
    },
  ],
});
const submission = (text: string) => ({ activity: "diagnosis", audioSeconds: 5, attempt: attemptOf(text) });

function setup() {
  const storage = new MemoryStorage();
  let n = 0;
  let at = MORNING;
  const deps: Deps = {
    ...baseDeps,
    data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => at }),
    now: () => at,
    newId: () => `id-${++n}`,
  };
  return { storage, deps, setTime: (d: Date) => (at = d) };
}

const start = () => new Request(`${API}/diagnoses`, { method: "POST", headers: asOwner() });
const patch = (id: string, body: unknown) =>
  new Request(`${API}/diagnoses/${id}`, {
    method: "PATCH",
    headers: asOwner({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });

/** The PATCH body that records the diagnosis's next part (or answers the questions). */
function nextBody(record: DiagnosisRecord): unknown {
  const step = nextStep(record);
  switch (step.kind) {
    case "chunk":
    case "words":
      return { part: step, attempts: [submission(referenceText(step, record.plan, { passage: content.passage, fresh: null }))] };
    case "free-speech":
      return { part: step, attempts: [submission("We moved the deploy."), submission("Then it was fine.")] };
    case "questions":
      return { answers: { repeatRequests: "sometimes", confidence: 3 } };
    case "finish":
      return { complete: true };
  }
}

async function body<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe("POST /diagnoses", () => {
  it("starts a diagnosis with every Word List word and stores its record", async () => {
    const { storage, deps } = setup();
    const res = await handle(start(), deps);
    expect(res.status).toBe(201);
    const { diagnosis, passage } = await body<DiagnosisResponse>(res);
    expect(diagnosis).toMatchObject({ id: "id-1", createdAt: MORNING.toISOString(), completedAt: null, answers: null });
    expect(diagnosis.plan.passageVersion).toBe(content.passage.version);
    expect(diagnosis.plan.wordGroups.flat()).toHaveLength(content.wordList.words.filter((w) => !w.reviewOnly).length);
    expect(passage.chunks).toEqual(content.passage.chunks.map((c) => c.text));
    expect(JSON.parse(storage.files.get(diagnosisPath("id-1"))!.content)).toEqual(diagnosis);

    const state = await body<StateResponse>(await handle(get("/state", asOwner()), deps));
    expect(state.openDiagnosis).toMatchObject({ id: "id-1", completedAt: null });
  });

  it("resumes today's unfinished diagnosis instead of starting another", async () => {
    const { deps, setTime } = setup();
    await handle(start(), deps);
    setTime(EVENING);
    const res = await handle(start(), deps);
    expect(res.status).toBe(200);
    expect((await body<DiagnosisResponse>(res)).diagnosis.id).toBe("id-1");
  });

  it("starts a new diagnosis on another day; yesterday's can no longer be resumed", async () => {
    const { deps, setTime } = setup();
    await handle(start(), deps);
    setTime(NEXT_DAY);
    const res = await handle(start(), deps);
    expect(res.status).toBe(201);
    const { diagnosis } = await body<DiagnosisResponse>(res);
    expect(diagnosis.id).not.toBe("id-1");
    const old = await handle(patch("id-1", { answers: { repeatRequests: "never", confidence: 2 } }), deps);
    expect(old.status).toBe(409);
    expect(await old.json()).toEqual({ error: "expired" });
  });

  it("is 503 without the data repo", async () => {
    const res = await handle(start(), baseDeps);
    expect(res.status).toBe(503);
  });
});

describe("PATCH /diagnoses/:id", () => {
  it("stores each part's Attempts with the diagnosis id, then marks the part done", async () => {
    const { storage, deps } = setup();
    const { diagnosis } = await body<DiagnosisResponse>(await handle(start(), deps));
    const res = await handle(patch(diagnosis.id, nextBody(diagnosis)), deps);
    expect(res.status).toBe(200);
    const updated = (await body<DiagnosisResponse>(res)).diagnosis;
    expect(updated.done.chunks).toEqual([0]);

    const lines = storage.files.get(attemptsPath("2026-12-18"))!.content.trim().split("\n");
    const record = parseRecord(JSON.parse(lines[0]!));
    expect(record).toMatchObject({ activity: "diagnosis", diagnosisId: diagnosis.id });
    expect(record.attempt.referenceText).toBe(content.passage.chunks[0]!.text);
    // The chunk's prosodic annotations come from the passage.
    expect(record.annotations).toEqual(content.passage.chunks[0]!.annotations.map((a) => a.type));
  });

  it("refuses a part already recorded without storing its Attempts again", async () => {
    const { storage, deps } = setup();
    const { diagnosis } = await body<DiagnosisResponse>(await handle(start(), deps));
    const again = nextBody(diagnosis);
    await handle(patch(diagnosis.id, again), deps);
    const res = await handle(patch(diagnosis.id, again), deps);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "already_done" });
    expect(storage.files.get(attemptsPath("2026-12-18"))!.content.trim().split("\n")).toHaveLength(1);
  });

  it("refuses an Attempt of another text, and an unknown diagnosis", async () => {
    const { deps } = setup();
    const { diagnosis } = await body<DiagnosisResponse>(await handle(start(), deps));
    const wrong = await handle(patch(diagnosis.id, { part: { kind: "chunk", index: 0 }, attempts: [submission("Hello.")] }), deps);
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toMatchObject({ error: "invalid_update" });
    const missing = await handle(patch("nope", { complete: true }), deps);
    expect(missing.status).toBe(404);
  });

  it("refuses to complete before every part is done", async () => {
    const { deps } = setup();
    const { diagnosis } = await body<DiagnosisResponse>(await handle(start(), deps));
    const res = await handle(patch(diagnosis.id, { complete: true }), deps);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "incomplete" });
  });

  it("runs a whole diagnosis, paused and resumed, and the profile and Targets follow from it", async () => {
    const { storage, deps, setTime } = setup();
    // Earlier natural speech with plenty of /θ/ errors, so a Target can be picked.
    const code = "G1";
    const seeded: LearnerState = {
      ...emptyState(config.learnerId, catalogue),
      days: { "2026-12-17": { attempts: 3, audioSeconds: 12, lastAt: "2026-12-17T10:00:00.000Z", items: { [code]: { errors: 8, opportunities: 20, examples: [] } } } },
    };
    storage.put("state.json", JSON.stringify(seeded));

    let { diagnosis } = await body<DiagnosisResponse>(await handle(start(), deps));
    for (let i = 0; i < 3; i++) diagnosis = (await body<DiagnosisResponse>(await handle(patch(diagnosis.id, nextBody(diagnosis)), deps))).diagnosis;

    // The app is closed; later the same day it starts again and continues at the next part.
    setTime(EVENING);
    diagnosis = (await body<DiagnosisResponse>(await handle(start(), deps))).diagnosis;
    expect(nextStep(diagnosis)).toEqual({ kind: "chunk", index: 3 });

    let before = await body<StateResponse>(await handle(get("/state", asOwner()), deps));
    expect(before.targets).toEqual([]);

    while (diagnosis.completedAt === null) {
      const res = await handle(patch(diagnosis.id, nextBody(diagnosis)), deps);
      expect(res.status).toBe(200);
      diagnosis = (await body<DiagnosisResponse>(res)).diagnosis;
    }
    expect(diagnosis.answers).toEqual({ repeatRequests: "sometimes", confidence: 3 });
    expect(diagnosis.completedAt).toBe(EVENING.toISOString());

    const after = await body<StateResponse>(await handle(get("/state", asOwner()), deps));
    expect(after.openDiagnosis).toBeNull();
    expect(after.state.diagnoses).toMatchObject([
      {
        id: diagnosis.id,
        createdAt: MORNING.toISOString(),
        completedAt: EVENING.toISOString(),
        passageVersion: 1,
        answers: { repeatRequests: "sometimes", confidence: 3 },
        // One /θ/ error per Attempt of the passage and free speech; the Word List words are not compared.
        results: { items: { G11: { errors: diagnosis.plan.chunkCount + 2 } }, fresh: {} },
      },
    ]);
    // The Baseline still needs a second diagnosis, from tomorrow.
    expect(after.nextDiagnosis).toEqual({ kind: "second", dueOn: "2026-12-19", due: false, newPassage: false });
    expect(after.trend).toMatchObject([{ passageVersion: 1, baselineComplete: false, diagnoses: [{ id: diagnosis.id, role: "baseline" }] }]);
    // The diagnosis's Attempts (free speech included) are in today's profile counts.
    expect(after.state.days["2026-12-18"]!.attempts).toBe(diagnosis.plan.chunkCount + diagnosis.plan.wordGroups.length + 2);
    expect(after.targets.map((t) => t.code)).toContain(code);
    expect(after.targets[0]).toMatchObject({ rung: "minimal-pairs", rungNumber: 1, threshold: 80, score: null });

    // A rebuild from the records keeps the diagnosis and the Targets.
    before = await body<StateResponse>(await handle(new Request(`${API}/state/rebuild`, { method: "POST", headers: asOwner() }), deps));
    expect(before.state.diagnoses).toEqual(after.state.diagnoses);
    expect(before.targets).toEqual(after.targets);
  });
});

describe("PATCH /diagnoses/:id after a failure", () => {
  it("does not store a part's Attempts twice when the record write failed and the part is sent again", async () => {
    const { storage, deps } = setup();
    const { diagnosis } = await body<DiagnosisResponse>(await handle(start(), deps));
    const part = nextBody(diagnosis);
    storage.beforeWrite = (path) => {
      if (path === diagnosisPath(diagnosis.id)) throw new Error("GitHub 502");
    };
    expect((await handle(patch(diagnosis.id, part), deps)).status).toBe(502);
    storage.beforeWrite = undefined;
    expect((await handle(patch(diagnosis.id, part), deps)).status).toBe(200);
    expect(storage.files.get(attemptsPath("2026-12-18"))!.content.trim().split("\n")).toHaveLength(1);
  });

  it("lists a completed diagnosis in the state when the completing state write failed", async () => {
    const { storage, deps } = setup();
    let { diagnosis } = await body<DiagnosisResponse>(await handle(start(), deps));
    while (nextStep(diagnosis).kind !== "finish") {
      diagnosis = (await body<DiagnosisResponse>(await handle(patch(diagnosis.id, nextBody(diagnosis)), deps))).diagnosis;
    }
    storage.beforeWrite = (path) => {
      if (path === "state.json") throw new Error("GitHub 502");
    };
    expect((await handle(patch(diagnosis.id, { complete: true }), deps)).status).toBe(502);
    storage.beforeWrite = undefined;
    expect((await handle(patch(diagnosis.id, { complete: true }), deps)).status).toBe(200);
    const state = await body<StateResponse>(await handle(get("/state", asOwner()), deps));
    expect(state.openDiagnosis).toBeNull();
    expect(state.state.diagnoses[0]!.completedAt).not.toBeNull();
  });
});

describe("a completed diagnosis in a state from before results were kept", () => {
  it("gets its results from the stored Attempts on the next read", async () => {
    const { storage, deps } = setup();
    let { diagnosis } = await body<DiagnosisResponse>(await handle(start(), deps));
    while (diagnosis.completedAt === null) {
      diagnosis = (await body<DiagnosisResponse>(await handle(patch(diagnosis.id, nextBody(diagnosis)), deps))).diagnosis;
    }
    const before = JSON.parse(storage.files.get("state.json")!.content) as LearnerState;
    const old = { id: diagnosis.id, createdAt: diagnosis.createdAt, completedAt: diagnosis.completedAt, passageVersion: 1 };
    storage.put("state.json", JSON.stringify({ ...before, diagnoses: [old] }));

    const after = await body<StateResponse>(await handle(get("/state", asOwner()), deps));
    expect(after.state).toEqual(before);
    expect(JSON.parse(storage.files.get("state.json")!.content)).toEqual(before);
  });
});
