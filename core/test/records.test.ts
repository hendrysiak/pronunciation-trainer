import { describe, expect, it } from "vitest";
import {
  applyAttempts,
  attemptFromAzure,
  AZURE_F0_MONTHLY_SECONDS,
  azureUsage,
  dayOf,
  deriveState,
  emptyState,
  InvalidSubmission,
  parseRecord,
  parseState,
  parseSubmissions,
  toRecord,
  type AttemptSubmission,
} from "../src/index";
import realDeploy from "./fixtures/azure-real-deploy.json";

const attempt = attemptFromAzure(realDeploy, "I think it takes three minutes to deploy.");
const submission: AttemptSubmission = { activity: "scoring-test", audioSeconds: 4.2, attempt };
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function problem(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    if (error instanceof InvalidSubmission) return error.path;
    throw error;
  }
  return undefined;
}

function record(createdAt: string, audioSeconds = 4.2, id = createdAt) {
  return toRecord({ ...submission, audioSeconds }, { id, learnerId: "learner-1", createdAt: new Date(createdAt) });
}

describe("parseSubmissions", () => {
  it("accepts a real scored Attempt as sent over JSON", () => {
    const parsed = parseSubmissions(clone({ attempts: [submission] }));
    expect(parsed).toEqual([submission]);
  });

  it("rejects audio, wherever it is put", () => {
    const withAudio = (place: (body: { attempts: Record<string, unknown>[] }) => void) => {
      const body = clone({ attempts: [submission] }) as unknown as { attempts: Record<string, unknown>[] };
      place(body);
      return problem(() => parseSubmissions(body));
    };
    expect(withAudio((b) => (b.attempts[0]!.audio = "UklGRiQAAABXQVZF"))).toBe("attempts[0].audio");
    expect(withAudio((b) => ((b.attempts[0]!.attempt as Record<string, unknown>).audioBase64 = "UklG"))).toBe(
      "attempts[0].attempt.audioBase64",
    );
    expect(withAudio((b) => ((b as Record<string, unknown>).recording = [1, 2, 3]))).toBe("body.recording");
    const nested = withAudio((b) => {
      const words = (b.attempts[0]!.attempt as { words: Record<string, unknown>[] }).words;
      words[0]!.wav = "UklG";
    });
    expect(nested).toBe("attempts[0].attempt.words[0].wav");
  });

  it("rejects text too long to be a transcript, so audio cannot hide in one", () => {
    const body = clone({ attempts: [submission] });
    body.attempts[0]!.attempt.recognizedText = "A".repeat(100_000);
    expect(problem(() => parseSubmissions(body))).toBe("attempts[0].attempt.recognizedText");
  });

  it("rejects an empty list, too many Attempts, and bad values", () => {
    expect(problem(() => parseSubmissions({ attempts: [] }))).toBe("attempts");
    expect(problem(() => parseSubmissions({ attempts: Array(21).fill(submission) }))).toBe("attempts");
    expect(problem(() => parseSubmissions(null))).toBe("body");
    expect(problem(() => parseSubmissions({ attempts: [{ ...submission, activity: "karaoke" }] }))).toBe(
      "attempts[0].activity",
    );
    expect(problem(() => parseSubmissions({ attempts: [{ ...submission, audioSeconds: -1 }] }))).toBe(
      "attempts[0].audioSeconds",
    );
    const badScore = clone(submission);
    badScore.attempt.scores.accuracy = 101;
    expect(problem(() => parseSubmissions({ attempts: [badScore] }))).toBe("attempts[0].attempt.scores.accuracy");
  });
});

describe("records", () => {
  it("carry learner id, schema version, created-at and id, and read back unchanged", () => {
    const r = record("2026-12-18T09:00:00.000Z");
    expect(r).toMatchObject({ id: r.id, learnerId: "learner-1", schemaVersion: 1, createdAt: "2026-12-18T09:00:00.000Z" });
    expect(parseRecord(clone(r))).toEqual(r);
    expect(dayOf(r.createdAt)).toBe("2026-12-18");
  });

  it("refuse a stored record with extra fields", () => {
    expect(problem(() => parseRecord({ ...clone(record("2026-12-18T09:00:00Z")), audio: "x" }))).toBe("record.audio");
  });
});

describe("derived state", () => {
  const records = [
    record("2026-11-30T23:59:00Z", 10),
    record("2026-12-01T08:00:00Z", 3.5),
    record("2026-12-01T09:00:00Z", 6.25),
    record("2026-12-18T09:00:00Z", 2),
  ];

  it("counts Attempts per day and Azure seconds per month", () => {
    const state = deriveState("learner-1", records);
    expect(state.attempts).toEqual({
      total: 4,
      perDay: { "2026-11-30": 1, "2026-12-01": 2, "2026-12-18": 1 },
      lastAt: "2026-12-18T09:00:00.000Z",
    });
    expect(state.azureSeconds).toEqual({ "2026-11": 10, "2026-12": 11.75 });
  });

  it("built step by step equals the state rebuilt from all records", () => {
    let state = emptyState("learner-1");
    for (const r of records) state = applyAttempts(state, [r]);
    expect(state).toEqual(deriveState("learner-1", [...records].reverse()));
  });

  it("does not change the state it is given", () => {
    const before = deriveState("learner-1", records.slice(0, 2));
    const copy = clone(before);
    applyAttempts(before, records.slice(2));
    expect(before).toEqual(copy);
  });

  it("gives this month's Azure usage against the F0 allowance", () => {
    const state = deriveState("learner-1", records);
    expect(azureUsage(state, new Date("2026-12-20T12:00:00Z"))).toEqual({
      month: "2026-12",
      seconds: 11.75,
      limitSeconds: AZURE_F0_MONTHLY_SECONDS,
    });
    expect(azureUsage(state, new Date("2027-01-01T00:00:00Z")).seconds).toBe(0);
    expect(AZURE_F0_MONTHLY_SECONDS).toBe(18_000);
  });

  it("reads back a stored state and rejects one it does not understand", () => {
    const state = deriveState("learner-1", records);
    expect(parseState(clone(state))).toEqual(state);
    expect(parseState({ ...state, schemaVersion: 2 })).toBeNull();
    expect(parseState({ hello: "world" })).toBeNull();
  });
});
