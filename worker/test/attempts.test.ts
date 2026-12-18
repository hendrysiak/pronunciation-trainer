import { describe, expect, it } from "vitest";
import { deriveState, parseRecord, type AttemptSubmission } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { attemptsPath, createDataStore } from "../src/data-store";
import type { Limiter } from "../src/limits";
import { API, asOwner, baseDeps, config, get, MemoryStorage, post } from "./helpers";

const NOW = new Date("2026-12-18T09:30:00.000Z");
const DAY_FILE = attemptsPath("2026-12-18");

const submission: AttemptSubmission = {
  activity: "scoring-test",
  audioSeconds: 4.5,
  attempt: {
    schemaVersion: 1,
    referenceText: "Think.",
    recognizedText: "Think.",
    scores: { pronunciation: 72, accuracy: 70, fluency: 90, completeness: 100, prosody: null },
    words: [
      {
        word: "think",
        accuracy: 70,
        errorType: "Mispronunciation",
        phonemes: [
          { phoneme: "θ", accuracy: 40, alternatives: [{ phoneme: "t", score: 80 }, { phoneme: "θ", score: 30 }] },
          { phoneme: "ɪ", accuracy: 95, alternatives: [] },
          { phoneme: "ŋ", accuracy: 90, alternatives: [] },
          { phoneme: "k", accuracy: 92, alternatives: [] },
        ],
      },
    ],
  },
};

function setup(overrides: Partial<Deps> = {}) {
  const storage = new MemoryStorage();
  let n = 0;
  const deps: Deps = {
    ...baseDeps,
    data: createDataStore(storage, config.learnerId),
    now: () => NOW,
    newId: () => `id-${++n}`,
    ...overrides,
  };
  return { storage, deps };
}

function postAttempts(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${API}/attempts`, {
    method: "POST",
    headers: asOwner({ "Content-Type": "application/json", ...headers }),
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function storedRecords(storage: MemoryStorage, path = DAY_FILE) {
  const content = storage.files.get(path)?.content ?? "";
  return content
    .split("\n")
    .filter(Boolean)
    .map((line) => parseRecord(JSON.parse(line)));
}

describe("POST /attempts", () => {
  it("stores each Attempt as a record in the day's file and answers with ids and Azure usage", async () => {
    const { storage, deps } = setup();
    const res = await handle(postAttempts({ attempts: [submission, submission] }), deps);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      ids: ["id-1", "id-2"],
      azureUsage: { month: "2026-12", seconds: 9, limitSeconds: 18_000 },
    });
    expect(storedRecords(storage)).toEqual([
      { id: "id-1", learnerId: "learner-1", schemaVersion: 1, createdAt: NOW.toISOString(), ...submission },
      { id: "id-2", learnerId: "learner-1", schemaVersion: 1, createdAt: NOW.toISOString(), ...submission },
    ]);
  });

  it("appends: earlier records of the day stay as they were", async () => {
    const { storage, deps } = setup();
    await handle(postAttempts({ attempts: [submission] }), deps);
    const first = storage.files.get(DAY_FILE)!.content;
    await handle(postAttempts({ attempts: [submission] }), deps);
    expect(storage.files.get(DAY_FILE)!.content.startsWith(first)).toBe(true);
    expect(storedRecords(storage).map((r) => r.id)).toEqual(["id-1", "id-2"]);
  });

  it("puts records of another day in another file", async () => {
    let now = NOW;
    const { storage, deps } = setup({ now: () => now });
    await handle(postAttempts({ attempts: [submission] }), deps);
    now = new Date("2026-12-19T07:00:00Z");
    await handle(postAttempts({ attempts: [submission] }), deps);
    expect(storedRecords(storage)).toHaveLength(1);
    expect(storedRecords(storage, attemptsPath("2026-12-19"))).toHaveLength(1);
  });

  it("retries once when another device wrote the day file meanwhile, keeping both writes", async () => {
    const { storage, deps } = setup();
    await handle(postAttempts({ attempts: [submission] }), deps);
    const other = storage.files.get(DAY_FILE)!.content.replace(/"id-1"/, '"other-device"');
    let raced = false;
    storage.beforeWrite = (path) => {
      if (path === DAY_FILE && !raced) {
        raced = true;
        storage.put(path, storage.files.get(path)!.content + other);
      }
    };
    const res = await handle(postAttempts({ attempts: [submission] }), deps);
    expect(res.status).toBe(201);
    expect(storedRecords(storage).map((r) => r.id)).toEqual(["id-1", "other-device", "id-2"]);
  });

  it("gives up after a second conflict, with nothing half-written", async () => {
    const { storage, deps } = setup();
    let writes = 0;
    storage.beforeWrite = (path) => {
      if (path === DAY_FILE) storage.put(path, `{"from":"other device ${++writes}"}\n`);
    };
    const res = await handle(postAttempts({ attempts: [submission] }), deps);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "storage_unavailable" });
    expect(writes).toBe(2);
    expect(storage.files.get(DAY_FILE)!.content).toBe('{"from":"other device 2"}\n');
    expect(storage.files.has("state.json")).toBe(false);
  });

  it("refuses audio with 400 and stores nothing", async () => {
    const { storage, deps } = setup();
    const res = await handle(postAttempts({ attempts: [{ ...submission, audio: "UklGRiQAAABXQVZF" }] }), deps);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "invalid_attempts", details: expect.stringContaining("audio") });
    expect(storage.files.size).toBe(0);
  });

  it("refuses a body that is not JSON, or too large to be scores", async () => {
    const { storage, deps } = setup();
    const form = await handle(postAttempts("attempts=1", { "Content-Type": "application/x-www-form-urlencoded" }), deps);
    expect(form.status).toBe(415);
    expect((await handle(postAttempts("{not json"), deps)).status).toBe(400);
    const huge = JSON.stringify({ attempts: [submission], pad: "A".repeat(600 * 1024) });
    expect((await handle(postAttempts(huge), deps)).status).toBe(413);
    expect(storage.files.size).toBe(0);
  });

  it("is 403 without the owner's Access JWT, and stores nothing", async () => {
    const { storage, deps } = setup();
    const req = new Request(`${API}/attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attempts: [submission] }),
    });
    expect((await handle(req, deps)).status).toBe(403);
    expect(storage.files.size).toBe(0);
  });

  it("says so when the data repo is not set up", async () => {
    const res = await handle(postAttempts({ attempts: [submission] }), baseDeps);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "storage_not_configured" });
  });
});

describe("GET /state", () => {
  it("returns the derived state after writes, with this month's Azure usage", async () => {
    const { deps } = setup();
    await handle(postAttempts({ attempts: [submission, submission] }), deps);
    const res = await handle(get("/state", asOwner()), deps);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { state: unknown; azureUsage: unknown };
    expect(body.state).toMatchObject({
      learnerId: "learner-1",
      schemaVersion: 1,
      attempts: { total: 2, perDay: { "2026-12-18": 2 }, lastAt: NOW.toISOString() },
      azureSeconds: { "2026-12": 9 },
    });
    expect(body.azureUsage).toEqual({ month: "2026-12", seconds: 9, limitSeconds: 18_000 });
  });

  it("equals the state rebuilt from the append-only records", async () => {
    let now = NOW;
    const { storage, deps } = setup({ now: () => now });
    await handle(postAttempts({ attempts: [submission] }), deps);
    now = new Date("2026-12-19T07:00:00Z");
    await handle(postAttempts({ attempts: [submission, submission] }), deps);
    const stored = JSON.parse(storage.files.get("state.json")!.content);
    const records = [...storedRecords(storage), ...storedRecords(storage, attemptsPath("2026-12-19"))];
    expect(stored).toEqual(deriveState("learner-1", records));
  });

  it("rebuilds the state from the records when there is no state document", async () => {
    const { storage, deps } = setup();
    await handle(postAttempts({ attempts: [submission, submission] }), deps);
    storage.files.delete("state.json");
    const res = await handle(get("/state", asOwner()), deps);
    expect(((await res.json()) as { state: { attempts: { total: number } } }).state.attempts.total).toBe(2);
  });

  it("rebuilds the state on the next write if it was lost, counting each record once", async () => {
    const { storage, deps } = setup();
    await handle(postAttempts({ attempts: [submission] }), deps);
    storage.files.delete("state.json");
    await handle(postAttempts({ attempts: [submission] }), deps);
    const stored = JSON.parse(storage.files.get("state.json")!.content);
    expect(stored.attempts.total).toBe(2);
  });

  it("POST /state/rebuild rewrites the state from the records", async () => {
    const { storage, deps } = setup();
    await handle(postAttempts({ attempts: [submission] }), deps);
    storage.put("state.json", JSON.stringify({ ...JSON.parse(storage.files.get("state.json")!.content), azureSeconds: {} }));
    const res = await handle(post("/state/rebuild", asOwner()), deps);
    expect(res.status).toBe(200);
    expect(JSON.parse(storage.files.get("state.json")!.content).azureSeconds).toEqual({ "2026-12": 4.5 });
  });
});

describe("GET /session", () => {
  it("includes this month's Azure usage when the data repo is set up", async () => {
    const { deps } = setup();
    await handle(postAttempts({ attempts: [submission] }), deps);
    const res = await handle(get("/session", asOwner()), deps);
    expect(await res.json()).toEqual({
      learnerId: "learner-1",
      email: "owner@example.com",
      azureUsage: { month: "2026-12", seconds: 4.5, limitSeconds: 18_000 },
    });
  });

  it("still answers, without usage, when the data repo fails", async () => {
    const { storage, deps } = setup();
    storage.read = async () => {
      throw new Error("GitHub read state.json: HTTP 500");
    };
    const res = await handle(get("/session", asOwner()), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ azureUsage: null });
  });
});

describe("daily limits", () => {
  /** Allows `limit` requests per endpoint, counted here. */
  function countingLimiter(limit: number): Limiter & { counts: Map<string, number> } {
    const counts = new Map<string, number>();
    return {
      counts,
      async take(endpoint) {
        const used = counts.get(endpoint) ?? 0;
        if (used >= limit) return { allowed: false, used, limit };
        counts.set(endpoint, used + 1);
        return { allowed: true, used: used + 1, limit };
      },
    };
  }

  it("returns 429 past the day's limit, and the refused request stores nothing", async () => {
    const limiter = countingLimiter(2);
    const { storage, deps } = setup({ limiter });
    expect((await handle(postAttempts({ attempts: [submission] }), deps)).status).toBe(201);
    expect((await handle(postAttempts({ attempts: [submission] }), deps)).status).toBe(201);
    const refused = await handle(postAttempts({ attempts: [submission] }), deps);
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: "daily_limit", limit: 2 });
    expect(storedRecords(storage)).toHaveLength(2);
  });

  it("counts each endpoint separately, and only after auth and routing", async () => {
    const limiter = countingLimiter(1);
    const { deps } = setup({ limiter });
    await handle(postAttempts({ attempts: [submission] }), deps);
    expect((await handle(get("/state", asOwner()), deps)).status).toBe(200);
    await handle(get("/state"), deps);
    await handle(get("/nope", asOwner()), deps);
    expect([...limiter.counts]).toEqual([
      ["POST /attempts", 1],
      ["GET /state", 1],
    ]);
  });
});
