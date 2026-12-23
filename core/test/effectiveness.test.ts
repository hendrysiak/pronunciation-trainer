import { describe, expect, it } from "vitest";
import { effectiveness, effectivenessDue, loadCatalogue, noTargets, type DiagnosisSummary, type FreeSpeechCounts, type ItemCounts, type Targets } from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };

const catalogue = loadCatalogue(catalogueJson);
const hard = catalogue.items.filter((i) => i.measure === "hard");
const high = hard.find((i) => i.priority === "high")!.code;
const low = hard.find((i) => i.priority !== "high")!.code;
const indicative = catalogue.items.find((i) => i.measure === "indicative")!.code;
const c = (errors: number, opportunities: number): ItemCounts => ({ errors, opportunities });

function diagnosis(day: string, fresh: Record<string, ItemCounts>, whisper: number | null): DiagnosisSummary {
  return {
    id: day,
    createdAt: `${day}T08:00:00.000Z`,
    completedAt: `${day}T08:15:00.000Z`,
    passageVersion: 1,
    recording: null,
    whisper: whisper === null ? null : { errors: whisper, words: 100 },
    answers: null,
    results: { items: fresh, fresh },
  };
}

const practised: Targets = { ...noTargets(), active: [{ code: high, rung: "shadowing", since: "2026-12-20T09:00:00.000Z", demoted: false, sessions: [], practised: 5 }] };
const unpractised = (code: string): Targets["active"][number] => ({ code, rung: "minimal-pairs", since: "2026-12-20T09:00:00.000Z", demoted: false, sessions: [], practised: 0 });

/** Two Baseline diagnoses with half of the sounds wrong, and one on `day` with `now` of 20. */
function run(day: string, now: number, options: { free?: number | null; whisper?: number | null; targets?: Targets; other?: number } = {}) {
  const { free = now, whisper = 5, targets = practised, other = 10 } = options;
  const items = (errors: number, rest: number) => ({ [high]: c(errors, 20), [low]: c(rest, 20), [indicative]: c(20, 20) });
  const diagnoses = [diagnosis("2026-12-20", items(10, 10), 12), diagnosis("2026-12-22", items(10, 10), 14), diagnosis(day, items(now, other), whisper)];
  const freeSpeech: FreeSpeechCounts = { "2026-12-20": items(10, 10), "2026-12-22": items(10, 10), ...(free === null ? {} : { [day]: items(free, other) }) };
  return effectiveness({ catalogue, diagnoses, freeSpeech, targets });
}

describe("the Effectiveness Criterion", () => {
  it("is not told before 3 months, nor without a Baseline", () => {
    expect(run("2027-03-10", 1)).toMatchObject({ verdict: "too-early", stage: null, days: 78 });
    const first = diagnosis("2026-12-20", {}, 10);
    expect(effectiveness({ catalogue, diagnoses: [first], freeSpeech: {}, targets: practised })).toMatchObject({ verdict: "too-early", days: null });
    expect(effectivenessDue(catalogue, [first])).toBe(false);
  });

  it("after 3 months asks for 30% fewer errors of the practised Targets, on the Fresh Passage and in free speech", () => {
    const met = run("2027-03-20", 7);
    expect(met).toMatchObject({ verdict: "met", stage: "3-months", days: 88 });
    expect(met.fresh).toMatchObject({ before: 0.5, now: 0.35 });
    expect(met.fresh!.drop).toBeCloseTo(0.3);
    expect(run("2027-03-20", 8).verdict).toBe("not-met");
    expect(run("2027-03-20", 7, { free: 8 }).verdict).toBe("not-met");
  });

  it("leaves out Targets nobody practised and indicative items", () => {
    const targets = { ...practised, active: [...practised.active, unpractised(low), { ...unpractised(indicative), practised: 9 }] };
    expect(run("2027-03-20", 7, { targets, other: 20 }).verdict).toBe("met");
  });

  it("needs Whisper to hear better too", () => {
    expect(run("2027-03-20", 5, { whisper: 13 }).verdict).toBe("not-met");
    expect(run("2027-03-20", 5, { whisper: null }).verdict).toBe("no-data");
  });

  it("says no data with too little free speech, but a failed condition settles it", () => {
    expect(run("2027-03-20", 5, { free: null }).verdict).toBe("no-data");
    expect(run("2027-03-20", 10, { free: null }).verdict).toBe("not-met");
  });

  it("after 6 months asks for 20% off the profile weighted by priority", () => {
    // 40% fewer errors of the item that matters most and none fewer of the other.
    expect(run("2027-06-20", 6)).toMatchObject({ verdict: "met", stage: "6-months" });
    // The other way round it is not enough.
    expect(run("2027-06-20", 10, { other: 8 }).verdict).toBe("not-met");
  });

  it("after 6 months fails when a Mastered Target is back above the Baseline", () => {
    const mastered = { ...noTargets(), mastered: [{ code: low, since: "2027-02-01T09:00:00.000Z", checkedAt: "2027-02-01T09:00:00.000Z" }] };
    expect(run("2027-06-20", 1, { targets: mastered, other: 10 })).toMatchObject({ verdict: "met", relapsed: [] });
    expect(run("2027-06-20", 1, { targets: mastered, other: 16 })).toMatchObject({ verdict: "not-met", relapsed: [low] });
  });
});
