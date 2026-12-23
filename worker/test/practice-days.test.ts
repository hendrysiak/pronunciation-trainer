import { describe, expect, it } from "vitest";
import type { PracticeDaysResponse } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { createDataStore, PRACTICE_DAYS } from "../src/data-store";
import { asOwner, baseDeps, catalogue, config, get, MemoryStorage, postJson } from "./helpers";

const NOW = new Date("2026-12-22T09:00:00.000Z");

function setup() {
  const storage = new MemoryStorage();
  const data = createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => NOW });
  const deps: Deps = { ...baseDeps, data, now: () => NOW };
  const send = async (body?: unknown) => {
    const res = await handle(body === undefined ? get("/practice-days", asOwner()) : postJson("/practice-days", body), deps);
    return { status: res.status, body: (await res.json()) as PracticeDaysResponse };
  };
  return { storage, data, send };
}

const attempt = {
  activity: "word-review",
  audioSeconds: 2,
  attempt: {
    schemaVersion: 1,
    referenceText: "data",
    recognizedText: "data",
    scores: { pronunciation: 90, accuracy: 90, fluency: 90, completeness: 100, prosody: null },
    words: [],
  },
} as const;

describe("/practice-days", () => {
  it("starts empty, without a file", async () => {
    const { storage, send } = setup();
    expect(await send()).toEqual({ status: 200, body: { days: [] } });
    expect(storage.files.has(PRACTICE_DAYS)).toBe(false);
  });

  it("keeps each day once, and writes nothing for one it has", async () => {
    const { storage, send } = setup();
    expect(await send({ day: "2026-12-22" })).toEqual({ status: 201, body: { days: ["2026-12-22"] } });
    const { sha } = storage.files.get(PRACTICE_DAYS)!;
    expect((await send({ day: "2026-12-22" })).body.days).toEqual(["2026-12-22"]);
    expect(storage.files.get(PRACTICE_DAYS)!.sha).toBe(sha);
  });

  it("starts from the Attempts of the days before, and keeps them with the first new day", async () => {
    const { data, send } = setup();
    const createdAt = "2026-12-21T10:00:00.000Z";
    const records = Array.from({ length: 12 }, (_, i) => ({ id: `record-${i}`, learnerId: config.learnerId, schemaVersion: 1 as const, createdAt, ...structuredClone(attempt), attempt: { ...attempt.attempt, words: [] } }));
    await data.appendAttempts(records);
    expect((await send()).body.days).toEqual(["2026-12-21"]);
    expect((await send({ day: "2026-12-22" })).body.days).toEqual(["2026-12-21", "2026-12-22"]);
    expect((await send()).body.days).toEqual(["2026-12-21", "2026-12-22"]);
  });

  it("is 400 for a day that cannot be", async () => {
    const { send } = setup();
    expect(await send({ day: "2026-12-25" })).toMatchObject({ status: 400, body: { error: "invalid_day" } });
    expect(await send({})).toMatchObject({ status: 400, body: { error: "invalid_day" } });
  });

  it("never replaces a file that does not read", async () => {
    const { storage, send } = setup();
    storage.put(PRACTICE_DAYS, "broken");
    expect((await send({ day: "2026-12-22" })).status).toBe(502);
    expect(storage.files.get(PRACTICE_DAYS)!.content).toBe("broken");
  });
});
