import { describe, expect, it } from "vitest";
import {
  attemptFromAzure,
  classifyChange,
  diagnosisResults,
  diagnosisTrend,
  emptyState,
  hardErrorTrend,
  loadCatalogue,
  nextDiagnosis,
  noiseBand,
  parseState,
  toRecord,
  type DiagnosisSummary,
  type ItemCounts,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import realThink from "./fixtures/azure-think-three.json";

const catalogue = loadCatalogue(catalogueJson);
const [G1, G2] = catalogue.items.filter((i) => i.measure === "hard").map((i) => i.code) as [string, string];
const indicative = catalogue.items.find((i) => i.measure === "indicative")!.code;
const c = (errors: number, opportunities: number): ItemCounts => ({ errors, opportunities });

function diagnosis(day: string, results: Record<string, ItemCounts>, more: Partial<DiagnosisSummary> = {}): DiagnosisSummary {
  return {
    id: `${day}-${more.createdAt ?? ""}`,
    createdAt: `${day}T08:00:00.000Z`,
    completedAt: `${day}T08:15:00.000Z`,
    passageVersion: 1,
    recording: null,
    whisper: null,
    answers: { repeatRequests: "sometimes", confidence: 3 },
    results: { items: results, fresh: {} },
    ...more,
  };
}

describe("noiseBand", () => {
  it("takes the difference between the two Baseline diagnoses as noise", () => {
    // 60 of 100, then 40 of 100: half the time on average, 20 points apart.
    const band = noiseBand(c(60, 100), c(40, 100))!;
    expect(band.rate).toBeCloseTo(0.5);
    expect(band.noise).toBeCloseTo(0.2);
    expect(classifyChange(band, c(29, 100))).toBe("better");
    expect(classifyChange(band, c(30, 100))).toBe("no-change");
    expect(classifyChange(band, c(70, 100))).toBe("no-change");
    expect(classifyChange(band, c(71, 100))).toBe("worse");
  });

  it("still allows for chance when the two diagnoses happen to agree", () => {
    // 5 of 10 twice: the standard error of a difference is √(0.25 × 0.2) ≈ 0.22.
    const band = noiseBand(c(5, 10), c(5, 10))!;
    expect(band.noise).toBeCloseTo(0.224, 3);
    expect(classifyChange(band, c(3, 10))).toBe("no-change");
    expect(classifyChange(band, c(2, 10))).toBe("better");
    // No errors at all, twice: one error later is not yet "worse".
    expect(classifyChange(noiseBand(c(0, 10), c(0, 10)), c(1, 10))).toBe("no-change");
    expect(classifyChange(noiseBand(c(0, 10), c(0, 10)), c(4, 10))).toBe("worse");
  });

  it("says nothing with fewer than 5 opportunities in any of the diagnoses", () => {
    expect(noiseBand(c(2, 4), c(5, 10))).toBeNull();
    expect(noiseBand(c(5, 10), c(2, 4))).toBeNull();
    expect(classifyChange(noiseBand(c(5, 10), c(5, 10)), c(0, 4))).toBeNull();
    expect(classifyChange(null, c(0, 20))).toBeNull();
  });
});

describe("diagnosisTrend", () => {
  it("compares later diagnoses with the Baseline", () => {
    const [series] = diagnosisTrend(catalogue, [
      diagnosis("2026-12-20", { [G1]: c(6, 10), [G2]: c(5, 10) }),
      diagnosis("2026-12-22", { [G1]: c(6, 10), [G2]: c(5, 10) }),
      diagnosis("2027-01-19", { [G1]: c(1, 10), [G2]: c(6, 10) }),
    ]);
    expect(series).toMatchObject({ passageVersion: 1, baselineComplete: true });
    expect(series!.diagnoses.map((d) => [d.day, d.role])).toEqual([
      ["2026-12-20", "baseline"],
      ["2026-12-22", "baseline"],
      ["2027-01-19", "later"],
    ]);
    expect(series!.items.map((i) => [i.code, i.points.map((p) => p?.change)])).toEqual([
      [G1, [null, null, "better"]],
      [G2, [null, null, "no-change"]],
    ]);
  });

  it("does not complete the Baseline with a second diagnosis on the same day", () => {
    const morning = diagnosis("2026-12-20", { [G1]: c(6, 10) });
    const evening = diagnosis("2026-12-20", { [G1]: c(1, 10) }, { createdAt: "2026-12-20T20:00:00.000Z" });
    const [sameDay] = diagnosisTrend(catalogue, [morning, evening]);
    expect(sameDay!.baselineComplete).toBe(false);
    expect(sameDay!.diagnoses.map((d) => d.role)).toEqual(["baseline", "extra"]);
    expect(sameDay!.items[0]).toMatchObject({ band: null, points: [{ change: null }, { change: null }] });

    const [complete] = diagnosisTrend(catalogue, [morning, evening, diagnosis("2026-12-21", { [G1]: c(6, 10) })]);
    expect(complete!.diagnoses.map((d) => d.role)).toEqual(["baseline", "extra", "baseline"]);
    expect(complete!.items[0]!.band!.rate).toBeCloseTo(0.6);
  });

  it("starts a new Baseline when the passage version changes, and never compares the two", () => {
    const v2 = { passageVersion: 2 };
    const trend = diagnosisTrend(catalogue, [
      diagnosis("2026-12-20", { [G1]: c(6, 10) }),
      diagnosis("2026-12-22", { [G1]: c(6, 10) }),
      diagnosis("2027-01-19", { [G1]: c(0, 10) }, v2),
      diagnosis("2027-01-20", { [G1]: c(0, 10) }, v2),
      diagnosis("2027-02-17", { [G1]: c(6, 10) }, v2),
    ]);
    expect(trend.map((s) => [s.passageVersion, s.diagnoses.map((d) => d.role)])).toEqual([
      [2, ["baseline", "baseline", "later"]],
      [1, ["baseline", "baseline"]],
    ]);
    expect(trend[0]!.items[0]!.points[2]!.change).toBe("worse");
  });

  it("shows the Fresh Passage over hard items only, and Whisper's word error rate", () => {
    const made = (day: string, freshErrors: number, words: number) =>
      diagnosis(day, {}, {
        results: { items: {}, fresh: { [G1]: c(freshErrors, 20), [G2]: c(freshErrors, 20), [indicative]: c(9, 9) } },
        whisper: { errors: words, words: 70 },
      });
    const [series] = diagnosisTrend(catalogue, [made("2026-12-20", 10, 10), made("2026-12-22", 10, 11), made("2027-01-19", 2, 10)]);
    expect(series!.fresh.points.map((p) => p && [p.errors, p.opportunities, p.change])).toEqual([[20, 40, null], [20, 40, null], [4, 40, "better"]]);
    expect(series!.whisper.points[2]).toMatchObject({ errors: 10, opportunities: 70, change: "no-change" });
  });

  it("leaves unfinished diagnoses out, and has no trend before the first", () => {
    expect(diagnosisTrend(catalogue, [])).toEqual([]);
    expect(diagnosisTrend(catalogue, [diagnosis("2026-12-20", {}, { completedAt: null, results: null })])).toEqual([]);
  });
});

describe("diagnosisResults", () => {
  const attempt = attemptFromAzure(realThink, "Think three");
  const record = (part: string) =>
    toRecord({ activity: "diagnosis", audioSeconds: 3, attempt }, { id: part, learnerId: "l", createdAt: new Date("2026-12-20T08:00:00Z"), diagnosisId: "d", part });

  it("counts every part but the Word List words, and the Fresh Passage apart", () => {
    const one = diagnosisResults([record("fresh-0")], catalogue);
    expect(Object.keys(one.items).length).toBeGreaterThan(0);
    expect(one.fresh).toEqual(one.items);
    const all = diagnosisResults([record("chunk-0"), record("fresh-0"), record("free-speech"), record("words-0")], catalogue);
    expect(all.fresh).toEqual(one.fresh);
    for (const [code, counts] of Object.entries(one.items)) expect(all.items[code]!.opportunities).toBe(counts.opportunities * 3);
  });
});

describe("nextDiagnosis", () => {
  const on = (list: DiagnosisSummary[], day: string, version = 1) => nextDiagnosis(list, version, new Date(`${day}T10:00:00Z`));
  const first = diagnosis("2026-12-20", {});
  const second = diagnosis("2026-12-22", {});

  it("asks for a first diagnosis, then a second on another day", () => {
    expect(on([], "2026-12-20")).toEqual({ kind: "first", dueOn: "2026-12-20", due: true, newPassage: false });
    expect(on([first], "2026-12-20")).toEqual({ kind: "second", dueOn: "2026-12-21", due: false, newPassage: false });
    expect(on([first], "2026-12-23")).toMatchObject({ kind: "second", due: true });
  });

  it("then asks every 4 weeks after the last one", () => {
    expect(on([first, second], "2027-01-18")).toEqual({ kind: "regular", dueOn: "2027-01-19", due: false, newPassage: false });
    expect(on([first, second], "2027-01-19")).toMatchObject({ due: true });
    expect(on([first, second, diagnosis("2027-01-25", {})], "2027-01-26")).toMatchObject({ dueOn: "2027-02-22" });
  });

  it("asks for a new first diagnosis when the passage changed", () => {
    expect(on([first, second], "2026-12-23", 2)).toEqual({ kind: "first", dueOn: "2026-12-23", due: true, newPassage: true });
  });
});

describe("a stored opt-out from kept recordings", () => {
  it("survives settings that do not read otherwise", () => {
    const state = { ...emptyState("l", catalogue), settings: { thresholds: { GONE: 75 }, keepRecordings: false } };
    expect(parseState(state, catalogue)!.settings).toEqual({ thresholds: {}, keepRecordings: false });
  });
});

describe("a stored state from before results were kept", () => {
  it("has its old diagnoses measured again", () => {
    const { results: _, answers: __, ...old } = diagnosis("2026-12-20", {});
    const state = emptyState("l", catalogue);
    expect(parseState({ ...state, diagnoses: [old] }, catalogue)!.recount).toMatchObject({ days: [], diagnoses: [old.id] });
    expect(parseState({ ...state, diagnoses: [{ ...old, completedAt: null }] }, catalogue)!.recount).toBeUndefined();
    expect(parseState({ ...state, diagnoses: [diagnosis("2026-12-20", { [G1]: c(1, 5) })] }, catalogue)!.recount).toBeUndefined();
  });
});

describe("hardErrorTrend", () => {
  it("adds the hard items up and compares them with the Baseline, without the indicative ones", () => {
    const [series] = diagnosisTrend(catalogue, [
      diagnosis("2026-01-01", { [G1]: c(40, 100), [G2]: c(20, 100), [indicative]: c(90, 100) }),
      diagnosis("2026-01-02", { [G1]: c(35, 100), [G2]: c(25, 100) }),
      diagnosis("2026-01-30", { [G1]: c(10, 100), [G2]: c(10, 100), [indicative]: c(90, 100) }),
    ]);
    const row = hardErrorTrend(series!);
    expect(row.band!.rate).toBeCloseTo(0.3);
    expect(row.points.map((p) => [p!.errors, p!.opportunities, p!.change])).toEqual([[60, 200, null], [60, 200, null], [20, 200, "better"]]);
  });

  it("has no Baseline after one diagnosis, and no point for one without hard items", () => {
    const [series] = diagnosisTrend(catalogue, [diagnosis("2026-01-01", { [G1]: c(4, 20) }), diagnosis("2026-01-01", { [indicative]: c(1, 20) }, { createdAt: "2026-01-01T10:00:00.000Z" })]);
    const row = hardErrorTrend(series!);
    expect(row.band).toBeNull();
    expect(row.points).toEqual([{ errors: 4, opportunities: 20, rate: 0.2, change: null }, null]);
  });
});
