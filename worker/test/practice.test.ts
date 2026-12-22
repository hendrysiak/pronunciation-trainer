import { describe, expect, it } from "vitest";
import {
  noTargets,
  parseRecord,
  type Attempt,
  type PracticeResponse,
  type StateResponse,
} from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { attemptsPath, createDataStore, type DataStore } from "../src/data-store";
import { API, asOwner, baseDeps, catalogue, config, get, MemoryStorage } from "./helpers";

const DAY = new Date("2026-12-22T09:00:00.000Z");

/** "ship sheep" with /ɪ/ and /i/ at the given accuracies. */
const shipSheep = (ih: number, ee: number): Attempt => ({
  schemaVersion: 1,
  referenceText: "ship sheep",
  recognizedText: "ship sheep",
  scores: { pronunciation: 85, accuracy: 85, fluency: 90, completeness: 100, prosody: null },
  words: [
    { word: "ship", accuracy: 85, errorType: "None", phonemes: [ph("ʃ"), ph("ɪ", ih), ph("p")] },
    { word: "sheep", accuracy: 85, errorType: "None", phonemes: [ph("ʃ"), ph("i", ee), ph("p")] },
  ],
});
function ph(phoneme: string, accuracy = 95) {
  return { phoneme, accuracy, alternatives: [] };
}

const practice = (attempt: Attempt) => ({ activity: "targeted-practice", audioSeconds: 3, attempt });

function send(body: unknown): Request {
  return new Request(`${API}/practice`, {
    method: "POST",
    headers: asOwner({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
}

async function setup(code = "G3") {
  const storage = new MemoryStorage();
  const data: DataStore = createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => DAY });
  const deps: Deps = { ...baseDeps, data, now: () => DAY };
  // Targets are picked after a diagnosis; here one is made active directly.
  await data.updateState((s) => ({
    ...s,
    targets: { ...noTargets(), active: [{ code, rung: "minimal-pairs", since: DAY.toISOString(), demoted: false, sessions: [], practised: 0 }] },
  }));
  return { storage, deps };
}

async function body<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe("POST /practice", () => {
  it("scores the session by the Target's phonemes and stores its Attempts as Targeted Practice", async () => {
    const { storage, deps } = await setup();
    const res = await handle(send({ sessionId: "session-0001", code: "G3", attempts: [practice(shipSheep(70, 80))] }), deps);
    expect(res.status).toBe(201);
    const result = await body<PracticeResponse>(res);
    expect(result.session).toMatchObject({ id: "session-0001", rung: "minimal-pairs", score: 75, passed: false });
    expect(result.promotion).toBeNull();
    expect(result.targets[0]).toMatchObject({ code: "G3", score: 75, passedInARow: 0 });

    const lines = storage.files.get(attemptsPath("2026-12-22"))!.content.trim().split("\n");
    expect(lines.map((l) => parseRecord(JSON.parse(l)))).toEqual([
      expect.objectContaining({ id: "session-0001-0", activity: "targeted-practice", target: "G3" }),
    ]);
  });

  it("moves the Target up a rung after two passed sessions, and leaves the Error Profile alone", async () => {
    const { deps } = await setup();
    await handle(send({ sessionId: "session-0001", code: "G3", attempts: [practice(shipSheep(85, 90))] }), deps);
    const res = await handle(send({ sessionId: "session-0002", code: "G3", attempts: [practice(shipSheep(80, 82))] }), deps);
    const result = await body<PracticeResponse>(res);
    expect(result.promotion).toEqual({ code: "G3", from: "minimal-pairs", to: "reading-aloud" });
    expect(result.targets[0]).toMatchObject({ code: "G3", rung: "reading-aloud", rungNumber: 2 });

    const state = await body<StateResponse>(await handle(get("/state", asOwner()), deps));
    expect(state.state.targets.active[0]!.rung).toBe("reading-aloud");
    const g3 = state.errorProfile.hard.find((e) => e.code === "G3")!;
    expect(g3.opportunities).toBe(0);
  });

  it("counts a resent session once and stores its Attempts once", async () => {
    const { storage, deps } = await setup();
    const first = { sessionId: "session-0001", code: "G3", attempts: [practice(shipSheep(85, 90))] };
    await handle(send(first), deps);
    const again = await body<PracticeResponse>(await handle(send(first), deps));
    expect(again.promotion).toBeNull();
    expect(again.targets[0]).toMatchObject({ rung: "minimal-pairs", passedInARow: 1 });
    expect(storage.files.get(attemptsPath("2026-12-22"))!.content.trim().split("\n")).toHaveLength(1);
  });

  it("answers a resent session that finished the ladder as before", async () => {
    const { storage, deps } = await setup();
    await deps.data!.updateState((s) => ({ ...s, targets: { ...s.targets, active: [{ ...s.targets.active[0]!, rung: "free-response" }] } }));
    const last = { sessionId: "session-0002", code: "G3", attempts: [practice(shipSheep(85, 90))] };
    await handle(send({ ...last, sessionId: "session-0001" }), deps);
    const first = await body<PracticeResponse>(await handle(send(last), deps));
    expect(first.promotion).toEqual({ code: "G3", from: "free-response", to: "consolidating" });
    expect(first.targets).toEqual([]);

    const again = await handle(send(last), deps);
    expect(again.status).toBe(200);
    expect(await body<PracticeResponse>(again)).toEqual({ ...first, session: expect.objectContaining({ id: "session-0002", passed: true }) });
    expect(storage.files.get(attemptsPath("2026-12-22"))!.content.trim().split("\n")).toHaveLength(2);
  });

  it("is 409 for an item that is not an active Target, and 400 for a bad session", async () => {
    const { deps } = await setup();
    const notActive = await handle(send({ sessionId: "session-0001", code: "G4", attempts: [practice(shipSheep(85, 90))] }), deps);
    expect(notActive.status).toBe(409);
    expect(await notActive.json()).toEqual({ error: "not_active" });

    const wrong = await handle(
      send({ sessionId: "session-0001", code: "G3", attempts: [{ ...practice(shipSheep(85, 90)), activity: "diagnosis" }] }),
      deps,
    );
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toMatchObject({ error: "invalid_session" });
  });

  it("is 503 without the data repo", async () => {
    const res = await handle(send({ sessionId: "session-0001", code: "G3", attempts: [] }), baseDeps);
    expect(res.status).toBe(503);
  });
});
