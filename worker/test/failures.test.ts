import { describe, expect, it } from "vitest";
import { handle, type Deps } from "../src/app";
import { createDataStore, failuresPath } from "../src/data-store";
import { baseDeps, catalogue, config, MemoryStorage, postJson } from "./helpers";

const NOW = new Date("2026-12-28T21:35:00.000Z");
const failed = { kind: "other-words", referenceText: "colonel", seconds: 6.5, heard: "Colonial." };

function setup() {
  const storage = new MemoryStorage();
  let n = 0;
  const deps: Deps = {
    ...baseDeps,
    data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => NOW }),
    now: () => NOW,
    newId: () => `failure-${++n}`,
  };
  return { storage, deps };
}

describe("POST /attempts/failed", () => {
  it("adds one line per failure to the day file and nothing else", async () => {
    const { storage, deps } = setup();
    expect((await handle(postJson("/attempts/failed", failed), deps)).status).toBe(201);
    expect((await handle(postJson("/attempts/failed", { kind: "no-speech", referenceText: "nurse", seconds: 5 }), deps)).status).toBe(201);
    const lines = storage.files.get(failuresPath("2026-12-28"))!.content.trim().split("\n").map((l) => JSON.parse(l) as unknown);
    expect(lines).toEqual([
      { id: "failure-1", learnerId: "learner-1", schemaVersion: 1, createdAt: NOW.toISOString(), ...failed },
      { id: "failure-2", learnerId: "learner-1", schemaVersion: 1, createdAt: NOW.toISOString(), kind: "no-speech", referenceText: "nurse", seconds: 5 },
    ]);
    expect([...storage.files.keys()]).toEqual([failuresPath("2026-12-28")]);
  });

  it("refuses unknown fields, such as audio, and unknown kinds", async () => {
    const { storage, deps } = setup();
    expect((await handle(postJson("/attempts/failed", { ...failed, audio: "UklGRg==" }), deps)).status).toBe(400);
    expect((await handle(postJson("/attempts/failed", { ...failed, kind: "tired" }), deps)).status).toBe(400);
    expect(storage.files.size).toBe(0);
  });
});
