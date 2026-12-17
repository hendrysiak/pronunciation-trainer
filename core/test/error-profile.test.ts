import { describe, expect, it } from "vitest";
import { errorFrequency, MIN_OPPORTUNITIES } from "../src/index";

describe("errorFrequency", () => {
  it("is errors divided by opportunities once there are enough opportunities", () => {
    expect(errorFrequency({ errors: 3, opportunities: 12 })).toBe(0.25);
  });

  it("is zero when every opportunity was pronounced correctly", () => {
    expect(errorFrequency({ errors: 0, opportunities: MIN_OPPORTUNITIES })).toBe(0);
  });

  it("is unknown below the minimum number of opportunities", () => {
    expect(errorFrequency({ errors: 5, opportunities: MIN_OPPORTUNITIES - 1 })).toBeNull();
  });

  it("accepts a different minimum, e.g. for grammar items", () => {
    expect(errorFrequency({ errors: 1, opportunities: 5 }, 5)).toBe(0.2);
  });

  it("rejects counts that cannot come from real attempts", () => {
    expect(() => errorFrequency({ errors: 11, opportunities: 10 })).toThrow(RangeError);
    expect(() => errorFrequency({ errors: -1, opportunities: 10 })).toThrow(RangeError);
    expect(() => errorFrequency({ errors: 1.5, opportunities: 10 })).toThrow(RangeError);
  });
});
