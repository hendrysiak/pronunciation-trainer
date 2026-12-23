import { describe, expect, it } from "vitest";
import {
  attemptCount,
  attemptFromAzure,
  AZURE_F0_MONTHLY_SECONDS,
  azureUsage,
  CHECK_WEEKS,
  compactDays,
  COUNT_DAYS,
  dayOf,
  deriveState,
  emptyState,
  errorIsRising,
  errorProfile,
  EXAMPLE_DAYS,
  InvalidSubmission,
  KEPT_DAYS,
  loadCatalogue,
  parseRecord,
  parseState,
  parseSubmissions,
  PROFILE_WINDOW_DAYS,
  toRecord,
  withDay,
  withRecords,
  type AttemptSubmission,
} from "../src/index";
import { addDays } from "../src/trend";
import realDeploy from "./fixtures/azure-real-deploy.json";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };

const catalogue = loadCatalogue(catalogueJson);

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

  it("accepts a read chunk's passage annotations and refuses unknown ones", () => {
    const withAnnotations = { ...submission, annotations: ["wh-question", "list"] };
    expect(parseSubmissions(clone({ attempts: [withAnnotations] }))).toEqual([withAnnotations]);
    expect(problem(() => parseSubmissions({ attempts: [{ ...submission, annotations: ["shout"] }] }))).toBe(
      "attempts[0].annotations[0]",
    );
    const stored = toRecord(withAnnotations as AttemptSubmission, { id: "a", learnerId: "learner-1", createdAt: new Date() });
    expect(parseRecord(clone(stored))).toEqual(stored);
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

  it("summarises Attempts and Azure seconds per day", () => {
    const state = deriveState("learner-1", records, catalogue);
    expect(state.days).toEqual({
      "2026-11-30": { attempts: 1, audioSeconds: 10, lastAt: "2026-11-30T23:59:00.000Z", items: {} },
      "2026-12-01": { attempts: 2, audioSeconds: 9.75, lastAt: "2026-12-01T09:00:00.000Z", items: {} },
      "2026-12-18": { attempts: 1, audioSeconds: 2, lastAt: "2026-12-18T09:00:00.000Z", items: {}, ids: [records[3]!.id] },
    });
    expect(attemptCount(state)).toBe(4);
  });

  it("built day by day from whole day files equals the state rebuilt from all records", () => {
    let state = emptyState("learner-1", catalogue);
    state = withDay(state, "2026-12-01", records.slice(1, 2), catalogue);
    // The day file grew: the day is summarised again from all of it, never added twice.
    state = withDay(state, "2026-12-01", records.slice(1, 3), catalogue);
    state = withDay(state, "2026-12-01", records.slice(1, 3), catalogue);
    state = withDay(state, "2026-11-30", records.slice(0, 1), catalogue);
    state = withDay(state, "2026-12-18", records.slice(3), catalogue);
    expect(state).toEqual(deriveState("learner-1", [...records].reverse(), catalogue));
  });

  it("adds only the records a day has not counted, with the same result as its whole file", () => {
    const whole = withDay(emptyState("learner-1", catalogue), "2026-12-01", records.slice(1, 3), catalogue);
    const first = withDay(emptyState("learner-1", catalogue), "2026-12-01", records.slice(1, 2), catalogue);
    expect(withRecords(first, "2026-12-01", records.slice(1, 3), catalogue)).toEqual(whole);
    expect(withRecords(whole, "2026-12-01", records.slice(1, 3), catalogue)).toEqual(whole);
    // A state stored before days kept their ids.
    const { ids: _, ...old } = first.days["2026-12-01"]!;
    expect(withRecords({ ...first, days: { "2026-12-01": old } }, "2026-12-01", records.slice(1, 3), catalogue)).toBeNull();
  });

  it("keeps less of older days, but all that the Error Profile and the Target Checks read", () => {
    expect(EXAMPLE_DAYS).toBe(PROFILE_WINDOW_DAYS);
    expect(COUNT_DAYS).toBe(Math.max(...CHECK_WEEKS) * 7 + PROFILE_WINDOW_DAYS);
    const newest = "2027-12-20";
    // The error came back 55 days ago, just after the Target's last check.
    const full = (id: string, errors: number) => ({
      attempts: 1,
      audioSeconds: 5,
      lastAt: "",
      items: { G11: { errors, opportunities: 2, examples: [{ text: "think", expected: "θ", heard: "t", score: 40 }] } },
      ids: [id],
    });
    const days = Object.fromEntries(Array.from({ length: 800 }, (_, n) => [addDays(newest, -n), full(`r${n}`, n < 55 ? 1 : 0)]));
    const kept = compactDays(days);
    const at = (n: number) => kept[addDays(newest, -n)];
    expect(Object.keys(kept)).toHaveLength(KEPT_DAYS);
    expect(at(0)).toEqual(days[newest]);
    expect(at(1)!.ids).toBeUndefined();
    expect(at(EXAMPLE_DAYS - 1)!.items).toEqual(days[newest]!.items);
    expect(at(EXAMPLE_DAYS)!.items).toEqual({ G11: { errors: 1, opportunities: 2, examples: [] } });
    expect(at(COUNT_DAYS)!.items).toEqual({ G11: { errors: 0, opportunities: 2, examples: [] } });
    expect(at(COUNT_DAYS + 1)).toEqual({ attempts: 1, audioSeconds: 5, lastAt: "", items: {} });

    const before = { ...emptyState("learner-1", catalogue), days };
    const after = { ...before, days: kept };
    expect(parseState(clone(after), catalogue)).toEqual(after);
    const checked = { code: "G11", since: "2027-01-01T00:00:00Z", passed: 3, checkedAt: `${addDays(newest, -55)}T12:00:00Z` };
    expect(errorIsRising(days, checked, new Date(`${newest}T12:00:00Z`))).toBe(true);
    expect(errorIsRising(kept, checked, new Date(`${newest}T12:00:00Z`))).toBe(true);
    for (const now of [new Date(`${newest}T12:00:00Z`), new Date(`${addDays(newest, 10)}T12:00:00Z`)]) {
      expect(errorProfile(catalogue, after, now)).toEqual(errorProfile(catalogue, before, now));
      expect(azureUsage(after, now)).toEqual(azureUsage(before, now));
    }
  });

  it("does not change the state it is given", () => {
    const before = deriveState("learner-1", records.slice(0, 2), catalogue);
    const copy = clone(before);
    withDay(before, "2026-12-01", records.slice(1, 3), catalogue);
    expect(before).toEqual(copy);
  });

  it("gives this month's Azure usage against the F0 allowance", () => {
    const state = deriveState("learner-1", records, catalogue);
    expect(azureUsage(state, new Date("2026-12-20T12:00:00Z"))).toEqual({
      month: "2026-12",
      seconds: 11.75,
      limitSeconds: AZURE_F0_MONTHLY_SECONDS,
    });
    expect(azureUsage(state, new Date("2027-01-01T00:00:00Z")).seconds).toBe(0);
    expect(AZURE_F0_MONTHLY_SECONDS).toBe(18_000);
  });

  it("reads back a stored state and rejects one it does not understand", () => {
    const state = deriveState("learner-1", records, catalogue);
    expect(parseState(clone(state), catalogue)).toEqual(state);
    expect(parseState({ ...state, schemaVersion: 2 }, catalogue)).toBeNull();
    expect(parseState({ ...state, days: { "2026-12-01": { attempts: -1, audioSeconds: 0, lastAt: "" } } }, catalogue)).toBeNull();
    expect(parseState({ hello: "world" }, catalogue)).toBeNull();
  });
});
