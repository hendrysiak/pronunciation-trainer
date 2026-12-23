import { describe, expect, it } from "vitest";
import { addTelling, compareTellings, isLongEnough, laterDue, loadRetellingTopics, nextTelling, parseTelling, speechPace, spokenWords, storiesDue, type Pace, type Story } from "../src/index";
import topicsJson from "../../content/retelling-topics.v1.json" with { type: "json" };

const pace = (over: Partial<Pace> = {}): Pace => ({ words: 200, seconds: 120, wordsPerMinute: 100, pauses: 20, pauseSeconds: 18, ...over });
const at = (day: number, time = "10:00") => new Date(`2026-12-${String(day).padStart(2, "0")}T${time}:00.000Z`);
const telling = (n: number, story = "story-0001") => ({ id: `telling-000${n}`, story, topic: "lucky", pace: pace() });
const kinds = (stories: readonly Story[]) => stories.map((s) => s.tellings.map((t) => t.kind));

describe("addTelling", () => {
  it("makes a story of three: at first, at once and about a week later", () => {
    let stories = addTelling([], telling(1), at(1));
    stories = addTelling(stories, telling(2), at(1, "10:05"));
    stories = addTelling(stories, telling(3), at(8));
    expect(kinds(stories)).toEqual([["first", "again", "later"]]);
  });

  it("counts one sent again once, and changes nothing after the last telling", () => {
    const one = addTelling([], telling(1), at(1));
    expect(addTelling(one, telling(1), at(1))).toBe(one);
    const two = addTelling(one, telling(2), at(1));
    expect(addTelling(two, telling(3), at(2))).toBe(two);
    const three = addTelling(two, telling(4), at(9));
    expect(addTelling(three, telling(4), at(9))).toBe(three);
    expect(addTelling(three, telling(5), at(20))).toBe(three);
  });

  it("goes straight to the last telling when the second was left out", () => {
    expect(kinds(addTelling(addTelling([], telling(1), at(1)), telling(2), at(9)))).toEqual([["first", "later"]]);
  });

  it("keeps stories apart, also two on one topic", () => {
    expect(kinds(addTelling(addTelling([], telling(1), at(1)), telling(2, "story-0002"), at(1)))).toEqual([["first"], ["first"]]);
  });
});

describe("the next telling", () => {
  const one = addTelling([], telling(1), at(1))[0]!;
  const two = addTelling([one], telling(2), at(1, "10:05"))[0]!;

  it("is the second one only while the first is fresh", () => {
    expect(nextTelling(one, at(1, "10:30"))).toBe("again");
    expect(nextTelling(one, at(1, "12:00"))).toBeNull();
  });

  it("is the third one from a week after the first", () => {
    expect(nextTelling(two, at(1, "10:06"))).toBeNull();
    expect(nextTelling(two, at(7, "23:59"))).toBeNull();
    expect(nextTelling(two, at(8, "00:00"))).toBe("later");
    expect(nextTelling(one, at(20))).toBe("later");
    expect(laterDue(two)).toBe("2026-12-08");
  });

  it("is none once all are told", () => {
    const three = addTelling([two], telling(3), at(8))[0]!;
    expect(nextTelling(three, at(20))).toBeNull();
    expect(laterDue(three)).toBeNull();
  });

  it("lists the stories that are due, the one waiting longest first", () => {
    const stories = [...addTelling([], telling(1, "story-0002"), at(3)), two, ...addTelling([], telling(1, "story-0003"), at(9))];
    expect(storiesDue(stories, at(12)).map((s) => s.id)).toEqual(["story-0001", "story-0002"]);
  });
});

describe("compareTellings", () => {
  const story = (...paces: Pace[]): Story => ({
    id: "story-0001",
    topic: "lucky",
    tellings: paces.map((p, i) => ({ id: `telling-000${i}`, kind: (["first", "again", "later"] as const)[i]!, at: at(1).toISOString(), pace: p })),
  });

  it("compares speech rate and pauses a minute with the first telling", () => {
    const [first, again, later] = compareTellings(story(pace(), pace({ seconds: 90, wordsPerMinute: 120, pauses: 9 }), pace({ seconds: 90, wordsPerMinute: 90, pauses: 24 })));
    expect(first).toMatchObject({ pausesPerMinute: 10, change: null });
    expect(again).toMatchObject({ pausesPerMinute: 6, change: { rate: "faster", pauses: "fewer" } });
    expect(later).toMatchObject({ pausesPerMinute: 16, change: { rate: "slower", pauses: "more" } });
  });

  it("does not make a trend of a small difference, or of the length alone", () => {
    const [, again] = compareTellings(story(pace(), pace({ seconds: 60, wordsPerMinute: 104, pauses: 10 })));
    expect(again!.change).toEqual({ rate: "same", pauses: "same" });
  });

  it("works from Azure's word times", () => {
    // Words of 0.3 s, one starting every `step` seconds.
    const recording = (step: number) =>
      spokenWords({ NBest: [{ Words: Array.from({ length: 60 }, (_, i) => ({ Word: "a", Offset: Math.round(i * step * 1e7), Duration: 3e6 })) }] });
    const paces = [1, 0.5].map((step) => speechPace([recording(step)])!);
    expect(compareTellings(story(...paces))[1]!.change).toEqual({ rate: "faster", pauses: "fewer" });
  });

  it("handles a first telling without a pause", () => {
    const [, again] = compareTellings(story(pace({ pauses: 0 }), pace({ pauses: 3 })));
    expect(again!.change!.pauses).toBe("more");
  });
});

describe("parseTelling", () => {
  const topics = loadRetellingTopics(topicsJson);
  it("reads numbers only", () => {
    expect(parseTelling(telling(1), topics)).toEqual(telling(1));
  });
  it.each([
    [{ ...telling(1), topic: "nope" }],
    [{ ...telling(1), id: "x" }],
    [{ ...telling(1), transcript: "Once upon a time" }],
    [{ ...telling(1), pace: { ...pace(), pauses: -1 } }],
    [{ ...telling(1), pace: { ...pace(), words: "200" } }],
    [{ ...telling(1), pace: pace({ seconds: 10 }) }],
  ])("refuses %#", (body) => {
    expect(() => parseTelling(body, topics)).toThrow();
  });
  it("wants enough speech to compare", () => {
    expect(isLongEnough(pace())).toBe(true);
    expect(isLongEnough(pace({ seconds: 12 }))).toBe(false);
    expect(isLongEnough(null)).toBe(false);
  });
});
