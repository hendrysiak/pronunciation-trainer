import { describe, expect, it } from "vitest";
import { compareTakes, InvalidSubmission, nextTake, offeredTake, parseTake, parseTakeSubmission, takeWeakWords, type Take } from "../src/index";

const pace = (wordsPerMinute: number, pauses: number, seconds = 60) => ({ words: wordsPerMinute, seconds, wordsPerMinute, pauses, pauseSeconds: pauses });
const first: Take = {
  id: "talk-0001",
  at: "2027-01-04T20:00:00.000Z",
  scenarioId: "stand-up",
  behaviour: "disagrees",
  openings: [{ kind: "focus", code: "RP2", title: "It turned out" }],
  pace: pace(110, 9),
  weakWords: ["three", "deploy", "world"],
  suggestions: [
    { title: "It turned out", sentence: "It was empty.", richer: "It turned out to be empty." },
    { title: "Should have", sentence: "We didn't test it.", richer: "We should have tested it." },
  ],
};

describe("compareTakes", () => {
  it("says which suggestions were used, what became of the weak words, and both paces", () => {
    const second = { pace: pace(121, 12, 120), weakWords: ["deploy", "clothes"], said: "It turned out the deploy failed. Three times!", used: ["It turned out"] };
    expect(compareTakes(first, second)).toEqual({
      suggestions: [
        { title: "It turned out", richer: "It turned out to be empty.", used: true },
        { title: "Should have", richer: "We should have tested it.", used: false },
      ],
      words: { clear: ["three"], stillWeak: ["deploy"], notSaid: ["world"] },
      pace: { before: { wordsPerMinute: 110, pausesPerMinute: 9 }, now: { wordsPerMinute: 121, pausesPerMinute: 6 } },
    });
  });

  it("leaves out what is not known: suggestions before the analysis, pace after too little speech", () => {
    const { suggestions, pace: compared } = compareTakes(first, { pace: null, weakWords: [], said: "Yes.", used: null });
    expect(suggestions).toBeNull();
    expect(compared).toBeNull();
  });
});

describe("the take offered again", () => {
  it("is the latest conversation, until the end of the next day", () => {
    expect(nextTake(null, first, false)).toBe(first);
    const later = { ...first, id: "talk-0002", at: "2027-01-04T21:00:00.000Z" };
    expect(nextTake(first, later, false)).toBe(later);
    expect(offeredTake(first, new Date("2027-01-05T22:59:00.000Z"))).toBe(first);
    expect(offeredTake(first, new Date("2027-01-06T20:00:00.000Z"))).toBeNull();
    expect(offeredTake(null, new Date())).toBeNull();
  });

  it("is gone after its second take; a conversation that arrives late changes nothing", () => {
    const second = { ...first, id: "talk-0002", at: "2027-01-05T09:00:00.000Z" };
    expect(nextTake(first, second, true)).toBeNull();
    expect(nextTake(second, first, true)).toBe(second);
    expect(nextTake(second, first, false)).toBe(second);
  });

  it("is read back from the data repo, and dropped when it does not read", () => {
    expect(parseTake(JSON.parse(JSON.stringify(first)))).toEqual(first);
    for (const bad of [undefined, null, { ...first, at: "x" }, { ...first, behaviour: "shouts" }, { ...first, pace: {} }, { ...first, openings: [{}] }, { ...first, suggestions: [{}] }]) {
      expect(parseTake(bad)).toBeNull();
    }
  });
});

describe("what the app sends about a take", () => {
  const body = { scenarioId: "stand-up", isSecond: false, behaviour: null, pace: null, weakWords: ["three"] };
  it("is read, and refused when it does not follow the shape", () => {
    expect(parseTakeSubmission(body)).toEqual(body);
    for (const bad of [{ scenarioId: "../x" }, { isSecond: 1 }, { behaviour: "shouts" }, { pace: { words: 1 } }, { weakWords: Array(51).fill("a") }, { extra: 1 }]) {
      expect(() => parseTakeSubmission({ ...body, ...bad })).toThrow(InvalidSubmission);
    }
  });

  it("holds each weak word once", () => {
    expect(takeWeakWords(["Three", "three", "World"])).toEqual(["three", "world"]);
  });
});
