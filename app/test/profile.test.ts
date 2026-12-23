import { deriveState, diagnosisTrend, errorProfile, loadCatalogue, nextDiagnosis, parkedTargets } from "@pronunciation-trainer/core";
import { describe, expect, it } from "vitest";
import catalogueJson from "../../content/error-catalogue.v1.json";
import { finishRecount, loadProfile, splitByData, type ProfileState } from "../src/profile";

const API = "https://api.example.com";
const catalogue = loadCatalogue(catalogueJson);
const state = deriveState("learner-1", [], catalogue);
const profile = errorProfile(catalogue, state, new Date("2026-12-18T10:00:00Z"));

const respond = (res: () => Response) => (async () => res()) as unknown as typeof fetch;

describe("loadProfile", () => {
  it("reads the Error Profile from GET /state", async () => {
    const openDiagnosis = { id: "d1", createdAt: "2026-12-18T08:00:00.000Z", completedAt: null, passageVersion: 1 };
    const next = nextDiagnosis([], 1, new Date("2026-12-18T10:00:00Z"));
    const trend = diagnosisTrend(catalogue, []);
    const parked = parkedTargets(state, catalogue, new Date("2026-12-18T10:00:00Z"));
    const body = { state, azureUsage: { month: "2026-12", seconds: 0, limitSeconds: 18_000 }, errorProfile: profile, targets: [], openDiagnosis, nextDiagnosis: next, trend, parkedTargets: parked };
    expect(await loadProfile(API, respond(() => Response.json(body)))).toEqual({ kind: "loaded", profile, targets: [], active: [], openDiagnosis, keepRecordings: true, nextDiagnosis: next, trend, parked, recount: null });
  });

  it("still reads a server from before the trend and the settings existed", async () => {
    const body = { state: {}, errorProfile: profile, targets: [], openDiagnosis: null };
    expect(await loadProfile(API, respond(() => Response.json(body)))).toMatchObject({
      kind: "loaded", keepRecordings: true, nextDiagnosis: null, trend: [], parked: { due: [] },
    });
  });

  it("reports signed out, unreachable, server errors and an unreadable body", async () => {
    expect(await loadProfile(API, respond(() => new Response(null, { status: 403 })))).toEqual({ kind: "signed-out" });
    expect(await loadProfile(API, (async () => { throw new TypeError("offline"); }) as typeof fetch)).toEqual({ kind: "unreachable" });
    expect(await loadProfile(API, respond(() => Response.json({ error: "storage_not_configured" }, { status: 503 })))).toEqual({
      kind: "error", status: 503, error: "storage_not_configured",
    });
    expect(await loadProfile(API, respond(() => Response.json({ state })))).toMatchObject({ kind: "error", error: "unreadable" });
  });
});

describe("finishRecount", () => {
  const at = async (days: string[], lines = 0): Promise<ProfileState> => {
    const recount = { days, diagnoses: [], part: lines ? { lines, summary: {} } : null, added: 0 };
    return loadProfile(API, respond(() => Response.json({ state: days.length ? { ...state, recount } : state, errorProfile: profile, targets: [] })));
  };
  /** Answers one state after the other, then keeps giving the last. */
  const answers = (list: ProfileState[]) => {
    let calls = 0;
    return { load: async () => list[Math.min(calls++, list.length - 1)]!, calls: () => calls };
  };
  const run = (first: ProfileState, load: () => Promise<ProfileState>, live?: () => boolean) => finishRecount(first, load, live, async () => {});

  it("asks until the server has counted everything, also within one long day", async () => {
    const done = await at([]);
    const { load, calls } = answers([await at(["b", "a"], 40), await at(["b", "a"], 80), await at(["a"]), done]);
    expect(await run(await at(["b", "a"]), load)).toBe(done);
    expect(calls()).toBe(4);
  });

  it("asks nothing when nothing is left", async () => {
    const { load, calls } = answers([await at([])]);
    expect(await run(await at([]), load)).toBeNull();
    expect(calls()).toBe(0);
  });

  it("stops when the server gets no further, fails, or the screen is gone", async () => {
    const stuck = answers([await at(["a"])]);
    expect(await run(await at(["a"]), stuck.load)).toBeNull();
    expect(stuck.calls()).toBe(3);
    const down = answers([{ kind: "unreachable" }]);
    expect(await run(await at(["a"]), down.load)).toBeNull();
    expect(down.calls()).toBe(1);
    const gone = answers([await at([])]);
    expect(await run(await at(["a"]), gone.load, () => false)).toBeNull();
    expect(gone.calls()).toBe(0);
  });
});

describe("splitByData", () => {
  it("puts items below the opportunity minimum under 'not enough data'", () => {
    const { measured, waiting } = splitByData(profile.hard);
    expect(measured).toEqual([]);
    expect(waiting).toHaveLength(profile.hard.length);
  });
});
