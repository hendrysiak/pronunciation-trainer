import { describe, expect, it } from "vitest";
import { parseRecord, type DiagnosisResponse, type FreshPassage } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { attemptsPath, createDataStore, diagnosisPath, FRESH_INDEX, freshPassagePath, INDEX_STEP } from "../src/data-store";
import { LlmError, type Llm } from "../src/llm";
import { API, asOwner, baseDeps, catalogue, config, content, fakeLlm, MemoryStorage } from "./helpers";

const NOW = new Date("2026-12-22T09:00:00.000Z");

/** 67 words that cover every catalogue item, written as Haiku would answer. */
const good = {
  title: "Tom's long week",
  chunks: [
    { text: "Tom thought the release would be easy, but the old cache kept breaking on Thursday.", annotations: [{ type: "nuclear-stress", at: "Thursday" }] },
    { text: "Did you really check the logs before the meeting?", annotations: [{ type: "yes-no-question", at: "Did you really check the logs before the meeting" }] },
    { text: "Pete fixed the bug, but Kate wrote the tests.", annotations: [{ type: "contrastive-stress", at: "Pete" }, { type: "contrastive-stress", at: "Kate" }] },
    { text: "Where did the first error come from? We searched the server, the database, and the queue.", annotations: [{ type: "wh-question", at: "Where did the first error come from" }, { type: "list", at: "the server, the database, and the queue" }] },
    { text: "In the end, we rolled back the version and moved the deploy to Monday morning with a short note.", annotations: [] },
  ],
};
const short = { title: "Short", chunks: [{ text: "We shipped it.", annotations: [] }] };

function setup(llm: Llm | null) {
  const storage = new MemoryStorage();
  let n = 0;
  const deps: Deps = {
    ...baseDeps,
    data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => NOW }),
    llm,
    now: () => NOW,
    newId: () => `id-${++n}`,
  };
  return { storage, deps };
}

const postFresh = () => new Request(`${API}/passages/fresh`, { method: "POST", headers: asOwner() });

describe("POST /passages/fresh", () => {
  it("checks the draft and stores the first one that passes, with the prompt version", async () => {
    // The sample must itself pass, or the test proves nothing.
    const llm = fakeLlm([short, good]);
    const { storage, deps } = setup(llm);
    const res = await handle(postFresh(), deps);
    expect(res.status).toBe(201);
    const { passage } = (await res.json()) as { passage: FreshPassage };
    expect(passage).toMatchObject({ id: "id-1", title: good.title, promptVersion: content.freshPrompt.version, model: "claude-haiku-5-5" });
    expect(JSON.parse(storage.files.get(freshPassagePath("id-1"))!.content)).toEqual(passage);
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[0]!.system).toBe(content.freshPrompt.system);
    // The second try is told what was wrong with the first.
    expect(llm.requests[1]!.prompt).toMatch(/previous passage was rejected[\s\S]*It has 3 words/);
  });

  it("gives up after 3 refused tries", async () => {
    const llm = fakeLlm([short]);
    const { storage, deps } = setup(llm);
    const res = await handle(postFresh(), deps);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: "fresh_passage_failed" });
    expect(llm.requests).toHaveLength(3);
    expect([...storage.files.keys()].some((p) => p.startsWith("passages/"))).toBe(false);
  });

  it("never serves a passage twice", async () => {
    const llm = fakeLlm([good]);
    const { deps } = setup(llm);
    expect((await handle(postFresh(), deps)).status).toBe(201);
    const again = await handle(postFresh(), deps);
    expect(again.status).toBe(502);
    expect(await again.json()).toMatchObject({ problems: ["This text was used before."] });
  });

  it("reads the index, not the stored passages or the whole repo", async () => {
    const { storage, deps } = setup(fakeLlm([good]));
    expect((await handle(postFresh(), deps)).status).toBe(201);
    const reads: string[] = [];
    const read = storage.read.bind(storage);
    storage.read = async (path) => (reads.push(path), read(path));
    storage.list = storage.readFolder = async () => {
      throw new Error("listed");
    };
    expect((await handle(postFresh(), deps)).status).toBe(502);
    expect(reads).toEqual([FRESH_INDEX]);
  });

  it("makes the index from passages stored before there was one, a few at a time", async () => {
    const { storage, deps } = setup(fakeLlm([good]));
    await handle(postFresh(), deps);
    const [passage] = [...storage.files].filter(([path]) => path.startsWith("passages/fresh/")).map(([, f]) => JSON.parse(f.content) as FreshPassage);
    storage.files.clear();
    const old = Array.from({ length: INDEX_STEP + 2 }, (_, i) => ({ ...passage!, id: `old-${i}`, chunks: [{ text: `Old text number ${"x".repeat(i + 1)}.`, annotations: [] }] }));
    for (const p of old) storage.put(freshPassagePath(p.id), JSON.stringify(p));
    expect((await handle(postFresh(), deps)).status).toBe(201);
    expect(JSON.parse(storage.files.get(FRESH_INDEX)!.content)).toMatchObject({ unread: ["old-15.json", "old-16.json"] });
    // The new one is known, and the rest are read at the next one.
    expect((await handle(postFresh(), deps)).status).toBe(502);
    expect((await deps.data!.freshFingerprints()).size).toBe(old.length + 1);
  });

  it("is 503 without the Claude key and 502 when Claude fails", async () => {
    expect((await handle(postFresh(), setup(null).deps)).status).toBe(503);
    const down = await handle(postFresh(), setup(fakeLlm([new LlmError("unavailable", "529")])).deps);
    expect(down.status).toBe(502);
    expect(await down.json()).toEqual({ error: "llm_unavailable" });
  });
});

describe("a diagnosis with a Fresh Passage", () => {
  const start = () => new Request(`${API}/diagnoses`, { method: "POST", headers: asOwner() });

  it("gets a Fresh Passage when it starts, and stores its chunks' Attempts apart", async () => {
    const { storage, deps } = setup(fakeLlm([good]));
    const res = await handle(start(), deps);
    const body = (await res.json()) as DiagnosisResponse;
    expect(body.diagnosis.plan.fresh).toEqual({ id: "id-2", chunkCount: good.chunks.length });
    expect(body.fresh).toEqual({ title: good.title, chunks: good.chunks.map((c) => c.text) });

    const text = good.chunks[1]!.text;
    const attempt = { schemaVersion: 1, referenceText: text, recognizedText: text, scores: { pronunciation: 80, accuracy: 80, fluency: 80, completeness: 100, prosody: null }, words: [] };
    const patched = await handle(
      new Request(`${API}/diagnoses/${body.diagnosis.id}`, {
        method: "PATCH",
        headers: asOwner({ "Content-Type": "application/json" }),
        body: JSON.stringify({ part: { kind: "fresh", index: 1 }, attempts: [{ activity: "diagnosis", audioSeconds: 4, attempt }] }),
      }),
      deps,
    );
    expect(patched.status).toBe(200);
    const updated = ((await patched.json()) as DiagnosisResponse).diagnosis;
    expect(updated.done).toMatchObject({ chunks: [], freshChunks: [1] });
    const record = parseRecord(JSON.parse(storage.files.get(attemptsPath("2026-12-22"))!.content.trim()));
    expect(record).toMatchObject({ part: "fresh-1", diagnosisId: body.diagnosis.id, annotations: ["yes-no-question"] });
  });

  it("starts without a Fresh Passage when Claude is too slow", async () => {
    const slow: Llm = {
      json: ({ signal }) =>
        new Promise((_, reject) => signal?.addEventListener("abort", () => reject(new LlmError("unavailable", "aborted")))),
    };
    const { deps } = setup(slow);
    const res = await handle(start(), { ...deps, freshDeadlineMs: 20 });
    expect(res.status).toBe(201);
    expect(((await res.json()) as DiagnosisResponse).diagnosis.plan.fresh).toBeNull();
  });

  it("goes on without the Fresh Passage when its file cannot be read", async () => {
    const { storage, deps } = setup(fakeLlm([good]));
    const started = (await (await handle(start(), deps)).json()) as DiagnosisResponse;
    storage.files.delete(freshPassagePath(started.diagnosis.plan.fresh!.id));

    const resumed = await handle(start(), deps);
    expect(resumed.status).toBe(200);
    const body = (await resumed.json()) as DiagnosisResponse;
    expect(body.diagnosis.id).toBe(started.diagnosis.id);
    expect(body.diagnosis.plan.fresh).toBeNull();
    expect(body.fresh).toBeNull();
    expect(JSON.parse(storage.files.get(diagnosisPath(started.diagnosis.id))!.content).plan.fresh).toBeNull();
  });

  it("starts without a Fresh Passage when Claude is not set up or fails", async () => {
    for (const llm of [null, fakeLlm([new LlmError("unavailable", "down")])]) {
      const res = await handle(start(), setup(llm).deps);
      expect(res.status).toBe(201);
      const body = (await res.json()) as DiagnosisResponse;
      expect(body.diagnosis.plan.fresh).toBeNull();
      expect(body.fresh).toBeNull();
    }
  });
});
