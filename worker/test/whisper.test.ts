import { describe, expect, it } from "vitest";
import {
  diagnosisSummary,
  emptyState,
  newDiagnosis,
  planDiagnosis,
  type DiagnosisRecord,
  type DiagnosisResponse,
  type FreshPassage,
  type RecordingSlot,
  type StateResponse,
} from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { createDataStore, diagnosisPath, freshPassagePath } from "../src/data-store";
import type { RecordingStore } from "../src/recordings";
import { TranscriberError, type Transcriber } from "../src/transcriber";
import { API, asOwner, baseDeps, catalogue, config, content, get, MemoryStorage } from "./helpers";

const NOW = new Date("2026-12-22T09:00:00.000Z");

const passage: FreshPassage = {
  id: "fresh-id",
  learnerId: config.learnerId,
  schemaVersion: 1,
  createdAt: NOW.toISOString(),
  promptVersion: 1,
  model: "claude-haiku-5-5",
  catalogueVersion: catalogue.version,
  title: "A bug",
  chunks: [
    { text: "Pete fixed the bug.", annotations: [] },
    { text: "Kate wrote three tests.", annotations: [] },
  ],
  coverage: {},
};

/** A WAV header and a few samples: enough to be told apart from anything else. */
const WAV = new Uint8Array([...new TextEncoder().encode("RIFF____WAVEfmt "), 1, 2, 3, 200]);

class MemoryRecordings implements RecordingStore {
  readonly kept = new Map<string, Map<string, Uint8Array>>();
  async save(id: string, name: string, wav: Uint8Array) {
    this.kept.set(id, (this.kept.get(id) ?? new Map<string, Uint8Array>()).set(name, wav));
  }
  async list() {
    return [...this.kept.keys()];
  }
  async remove(id: string) {
    this.kept.delete(id);
  }
}

/** A diagnosis `d1` with a two-chunk Fresh Passage, already stored. */
function setup(options: { keep?: RecordingSlot | null; heard?: string | Error; completed?: boolean } = {}) {
  const { keep = null, heard = "Pit fixed the bug.", completed = false } = options;
  const storage = new MemoryStorage();
  const plan = planDiagnosis({
    passage: content.passage,
    fresh: passage,
    wordList: content.wordList,
    topics: content.topics,
    targets: emptyState(config.learnerId, catalogue).targets,
    completed: 0,
    keepRecording: keep,
  });
  const record: DiagnosisRecord = {
    ...newDiagnosis(plan, { id: "d1", learnerId: config.learnerId, catalogueVersion: catalogue.version, now: NOW }),
    completedAt: completed ? NOW.toISOString() : null,
  };
  storage.put(diagnosisPath("d1"), JSON.stringify(record));
  storage.put(freshPassagePath(passage.id), JSON.stringify(passage));
  storage.put("state.json", JSON.stringify({ ...emptyState(config.learnerId, catalogue), diagnoses: [diagnosisSummary(record, { items: {}, fresh: {} })] }));

  const calls: Uint8Array[] = [];
  const transcriber: Transcriber = {
    async transcribe(wav) {
      calls.push(wav);
      if (heard instanceof Error) throw heard;
      return heard;
    },
  };
  const recordings = new MemoryRecordings();
  const deps: Deps = {
    ...baseDeps,
    data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => NOW }),
    transcriber,
    recordings,
    now: () => NOW,
    newId: () => "d2",
  };
  const stored = () => JSON.parse(storage.files.get(diagnosisPath("d1"))!.content) as DiagnosisRecord;
  return { storage, deps, recordings, calls, stored };
}

const whisper = (query = "diagnosis=d1&chunk=0", body: BodyInit = WAV, type = "audio/wav") =>
  new Request(`${API}/whisper?${query}`, { method: "POST", headers: asOwner({ "Content-Type": type }), body });
const settings = (body: unknown) =>
  new Request(`${API}/settings`, { method: "PATCH", headers: asOwner({ "Content-Type": "application/json" }), body: JSON.stringify(body) });

describe("POST /whisper", () => {
  it("answers with the transcript and word errors, stores them with the diagnosis and discards the audio", async () => {
    const { deps, storage, recordings, calls, stored } = setup();
    const res = await handle(whisper(), deps);
    expect(res.status).toBe(201);
    const check = { index: 0, transcript: "Pit fixed the bug.", errors: 1, words: 4 };
    expect(await res.json()).toEqual({ check });
    expect(calls).toEqual([WAV]);
    expect(stored().freshChecks).toEqual([check]);
    expect(recordings.kept.size).toBe(0);
    expect([...storage.files.keys()].sort()).toEqual([diagnosisPath("d1"), freshPassagePath(passage.id), "state.json"].sort());
  });

  it("does not transcribe a chunk twice", async () => {
    const { deps, calls } = setup();
    await handle(whisper(), deps);
    const again = await handle(whisper(), deps);
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ check: { errors: 1 } });
    expect(calls).toHaveLength(1);
  });

  it("keeps the audio of a diagnosis chosen for the human rating", async () => {
    const { deps, recordings } = setup({ keep: "baseline" });
    await handle(whisper("diagnosis=d1&chunk=1"), deps);
    expect(recordings.kept.get("d1")).toEqual(new Map([["fresh-2", WAV]]));
  });

  it("still checks a recording it could not keep, and keeps it when sent again", async () => {
    const { deps, recordings, calls, stored } = setup({ keep: "baseline" });
    const save = recordings.save.bind(recordings);
    recordings.save = async () => {
      throw new Error("GitHub 502");
    };
    expect((await handle(whisper(), deps)).status).toBe(502);
    expect(stored().freshChecks).toHaveLength(1);
    recordings.save = save;
    expect((await handle(whisper(), deps)).status).toBe(200);
    expect(recordings.kept.get("d1")?.size).toBe(1);
    expect(calls).toHaveLength(1);
  });

  it("deletes a recording that was being saved during the opt-out", async () => {
    const { deps, recordings } = setup({ keep: "baseline" });
    const save = recordings.save.bind(recordings);
    recordings.save = async (...args) => {
      expect((await handle(settings({ keepRecordings: false }), deps)).status).toBe(200);
      await save(...args);
    };
    expect((await handle(whisper(), deps)).status).toBe(201);
    expect(recordings.kept.size).toBe(0);
  });

  it("discards it after an opt-out, even in a diagnosis already started", async () => {
    const { deps, recordings } = setup({ keep: "baseline" });
    await handle(settings({ keepRecordings: false }), deps);
    expect((await handle(whisper(), deps)).status).toBe(201);
    expect(recordings.kept.size).toBe(0);
  });

  it("does not lose a check when another device changes the diagnosis at the same time", async () => {
    const { deps, storage, stored } = setup();
    storage.beforeWrite = (path) => {
      storage.beforeWrite = undefined;
      storage.put(path, JSON.stringify({ ...stored(), answers: { repeatRequests: "often", confidence: 2 } }));
    };
    expect((await handle(whisper(), deps)).status).toBe(201);
    expect(stored()).toMatchObject({ answers: { confidence: 2 }, freshChecks: [{ index: 0 }] });
  });

  it("adds a check that comes after the diagnosis was completed to the state", async () => {
    const { deps } = setup({ completed: true });
    await handle(whisper(), deps);
    const { state } = (await (await handle(get("/state", asOwner()), deps)).json()) as StateResponse;
    expect(state.diagnoses[0]!.whisper).toEqual({ errors: 1, words: 4 });
  });

  it("refuses anything but a WAV recording of a chunk of a known diagnosis", async () => {
    const { deps, calls } = setup();
    expect((await handle(whisper("diagnosis=d1&chunk=2"), deps)).status).toBe(404);
    expect((await handle(whisper("diagnosis=nope&chunk=0"), deps)).status).toBe(404);
    expect((await handle(whisper("diagnosis=../state&chunk=0"), deps)).status).toBe(400);
    expect((await handle(whisper("diagnosis=d1"), deps)).status).toBe(400);
    expect((await handle(whisper(undefined, "RIFF, but not audio"), deps)).status).toBe(400);
    expect((await handle(whisper(undefined, "{}", "application/json"), deps)).status).toBe(415);
    expect((await handle(whisper(undefined, new Uint8Array(3 * 1024 * 1024)), deps)).status).toBe(413);
    expect(calls).toHaveLength(0);
  });

  it("is 503 without Workers AI, and 502 with nothing stored when Whisper fails", async () => {
    expect((await handle(whisper(), { ...setup().deps, transcriber: null })).status).toBe(503);
    const { deps, stored } = setup({ heard: new TranscriberError("4006: daily free allocation used up") });
    const res = await handle(whisper(), deps);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "transcriber_unavailable" });
    expect(stored().freshChecks).toEqual([]);
  });
});

describe("PATCH /settings", () => {
  it("deletes the kept recordings on opting out, and remembers it", async () => {
    const { deps, recordings } = setup({ keep: "baseline" });
    await handle(whisper(), deps);
    expect(recordings.kept.size).toBe(1);
    const res = await handle(settings({ keepRecordings: false }), deps);
    expect(await res.json()).toMatchObject({ settings: { keepRecordings: false } });
    expect(recordings.kept.size).toBe(0);
    const { state } = (await (await handle(get("/state", asOwner()), deps)).json()) as StateResponse;
    expect(state.settings.keepRecordings).toBe(false);
  });

  it("does not claim an opt-out when deleting failed", async () => {
    const { deps, recordings } = setup({ keep: "baseline" });
    await handle(whisper(), deps);
    recordings.remove = async () => {
      throw new Error("GitHub 502");
    };
    expect((await handle(settings({ keepRecordings: false }), deps)).status).toBe(502);
    const { state } = (await (await handle(get("/state", asOwner()), deps)).json()) as StateResponse;
    expect(state.settings.keepRecordings).toBe(true);
  });

  it("keeps nothing after the state file was lost, since an opt-out may have been lost with it", async () => {
    const { deps, storage } = setup();
    storage.files.delete("state.json");
    const { state } = (await (await handle(get("/state", asOwner()), deps)).json()) as StateResponse;
    expect(state.settings.keepRecordings).toBe(false);
  });

  it("refuses unknown settings", async () => {
    const { deps } = setup();
    for (const bad of [null, {}, { keepRecordings: "no" }, { keepRecordings: true, thresholds: {} }]) {
      expect((await handle(settings(bad), deps)).status).toBe(400);
    }
  });
});

describe("completing a diagnosis while Whisper is listening", () => {
  it("keeps the check in the state, whichever is listed last", async () => {
    const { deps, stored } = setup({ completed: true });
    const before = stored();
    await handle(whisper(), deps);
    // The completion lists the record as it wrote it, without the check.
    const state = await deps.data!.listDiagnosis(before);
    expect(state.diagnoses[0]!.whisper).toEqual({ errors: 1, words: 4 });
  });
});

describe("recordings of a diagnosis that was never completed", () => {
  it("are deleted when the next one that keeps recordings starts", async () => {
    const { deps, recordings } = setup({ keep: "baseline" });
    await handle(whisper(), deps);
    const tomorrow = new Date("2026-12-23T09:00:00.000Z");
    const draft = {
      title: "Tom's long week",
      chunks: [
        { text: "Tom thought the release would be easy, but the old cache kept breaking on Thursday.", annotations: [{ type: "nuclear-stress", at: "Thursday" }] },
        { text: "Did you really check the logs before the meeting?", annotations: [{ type: "yes-no-question", at: "Did you really check the logs before the meeting" }] },
        { text: "Pete fixed the bug, but Kate wrote the tests.", annotations: [{ type: "contrastive-stress", at: "Pete" }, { type: "contrastive-stress", at: "Kate" }] },
        { text: "Where did the first error come from? We searched the server, the database, and the queue.", annotations: [{ type: "wh-question", at: "Where did the first error come from" }, { type: "list", at: "the server, the database, and the queue" }] },
        { text: "In the end, we rolled back the version and moved the deploy to Monday morning with a short note.", annotations: [] },
      ],
    };
    const res = await handle(new Request(`${API}/diagnoses`, { method: "POST", headers: asOwner() }), {
      ...deps,
      llm: { json: async () => draft },
      now: () => tomorrow,
    });
    expect(((await res.json()) as DiagnosisResponse).diagnosis.plan.keepRecording).toBe("baseline");
    expect(recordings.kept.size).toBe(0);
  });
});
