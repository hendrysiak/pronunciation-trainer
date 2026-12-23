import { describe, expect, it } from "vitest";
import { levelFromAzure, levelFromEfSet, meanLevel, nextProbeLevel, probeEstimate, type ProbeLevel, type ProbeSet } from "../src/index";

const set = (level: ProbeLevel, right: number, total = 6): ProbeSet => ({ level, right, total });

describe("nextProbeLevel", () => {
  it("starts at B2", () => {
    expect(nextProbeLevel([], 4)).toBe("B2");
  });

  it("goes up with at least 75% right, down with at most half, and asks again in between", () => {
    expect(nextProbeLevel([set("B2", 3, 4)], 4)).toBe("C1");
    expect(nextProbeLevel([set("B2", 5)], 4)).toBe("C1");
    expect(nextProbeLevel([set("B2", 4)], 4)).toBe("B2");
    expect(nextProbeLevel([set("B2", 3)], 4)).toBe("B1");
  });

  it("ends after the last set, and past the top or the bottom", () => {
    expect(nextProbeLevel([set("B2", 6), set("C1", 4), set("C1", 4)], 3)).toBeNull();
    expect(nextProbeLevel([set("B2", 6), set("C1", 6), set("C2", 6)], 4)).toBeNull();
    expect(nextProbeLevel([set("B2", 0), set("B1", 1)], 4)).toBeNull();
  });

  it("ends early once it has passed one level and failed the next", () => {
    expect(nextProbeLevel([set("B2", 6), set("C1", 2)], 4)).toBe("B2");
    expect(nextProbeLevel([set("B2", 6), set("C1", 2), set("B2", 5)], 4)).toBeNull();
  });
});

describe("probeEstimate", () => {
  it("is the highest level with at least 60% right over all its sets", () => {
    expect(probeEstimate([set("B2", 6), set("C1", 2), set("B2", 5)])).toEqual({ level: "B2", confidence: "high" });
    expect(probeEstimate([set("B2", 6), set("C1", 5), set("C2", 1)])).toEqual({ level: "C1", confidence: "high" });
    expect(probeEstimate([set("B2", 2), set("B1", 5), set("B2", 3)])).toMatchObject({ level: "B1" });
  });

  it("is A2 when B1 was too hard, and nothing before the first set", () => {
    expect(probeEstimate([set("B2", 0), set("B1", 1)])).toEqual({ level: "A2", confidence: "high" });
    expect(probeEstimate([])).toBeNull();
  });

  it("is less sure near the limit or with only one side asked", () => {
    expect(probeEstimate([set("B2", 5), set("C1", 3), set("B2", 4)])).toEqual({ level: "B2", confidence: "medium" });
    expect(probeEstimate([set("B2", 4), set("B2", 4)])).toEqual({ level: "B2", confidence: "low" });
  });
});

describe("levels from elsewhere", () => {
  it("averages judgements, a tie downwards, and is less sure near a border", () => {
    expect(meanLevel([])).toBeNull();
    expect(meanLevel(["B2", "B2", "B2"])).toEqual({ level: "B2", confidence: "high" });
    expect(meanLevel(["B2", "C1"])).toEqual({ level: "B2", confidence: "low" });
    expect(meanLevel(["B2", "C1", "C1"])).toEqual({ level: "C1", confidence: "medium" });
  });

  it("reads EF SET bands and Azure's scores", () => {
    expect([40, 41, 50, 51, 60, 61, 70, 71].map(levelFromEfSet)).toEqual(["A2", "B1", "B1", "B2", "B2", "C1", "C1", "C2"]);
    expect([60, 70, 80, 90, 97].map(levelFromAzure)).toEqual(["A2", "B1", "B2", "C1", "C2"]);
  });
});
