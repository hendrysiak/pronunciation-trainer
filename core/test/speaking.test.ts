import { describe, expect, it } from "vitest";
import { addTelling, buildPlan, emptySpeaking, extraOffers, leastRecent, markDone, parseSpeaking, PLAN_MINUTES, type ExtraOffer, type LearnerSpeaking, type ListedPhrase, type PlanStep } from "../src/index";

const NOW = new Date("2026-12-23T10:00:00.000Z");
const day = (n: number) => new Date(`2026-12-${String(n).padStart(2, "0")}T10:00:00.000Z`);
const empty = emptySpeaking("learner-1");
const pace = { words: 200, seconds: 120, wordsPerMinute: 100, pauses: 20, pauseSeconds: 18 };
const told = (speaking: LearnerSpeaking, n: number): LearnerSpeaking => ({
  ...speaking,
  stories: addTelling(speaking.stories, { id: `telling-00${n}`, story: `story-00${n}`, topic: "lucky", pace }, day(n)),
});
/** One phrase reviewed on this day and due on that one. */
const phrase = (reviewed: number, due: string) =>
  [{ item: { code: "PV1" }, set: {}, card: { due, reviewedAt: day(reviewed).toISOString() } }] as unknown as ListedPhrase[];
const names = (offers: ExtraOffer[]) => offers.map((o) => (o.story ? `later ${o.story}` : o.exercise));

describe("extraOffers", () => {
  it("offers everything that can be done, and nothing that has not loaded", () => {
    expect(names(extraOffers({ phrases: phrase(1, "2026-12-20"), speaking: empty, now: NOW }))).toEqual(["three-ways", "retelling", "without-word", "phrases"]);
    expect(names(extraOffers({ phrases: phrase(1, "2026-12-20"), speaking: null, now: NOW }))).toEqual(["phrases"]);
    expect(extraOffers({ phrases: null, speaking: null, now: NOW })).toEqual([]);
  });

  it("offers phrases only when some are due", () => {
    expect(names(extraOffers({ phrases: phrase(1, "2026-12-24"), speaking: empty, now: NOW }))).not.toContain("phrases");
    expect(names(extraOffers({ phrases: [], speaking: empty, now: NOW }))).not.toContain("phrases");
  });

  it("lets them take turns: the one done longest ago comes first", () => {
    let speaking = markDone(empty, "situations", "running-late", day(22));
    speaking = markDone(speaking, "cards", "deadline", day(20));
    speaking = told(speaking, 21);
    expect(names(extraOffers({ phrases: phrase(19, "2026-12-23"), speaking, now: NOW }))).toEqual(["phrases", "without-word", "retelling", "three-ways"]);
  });

  it("puts a story first whose week is over", () => {
    const speaking = told(told(empty, 12), 10);
    const offers = extraOffers({ phrases: null, speaking, now: NOW });
    expect(names(offers)[0]).toBe("later story-0010");
    expect(offers[0]!.minutes).toBe(2);
    expect(names(extraOffers({ phrases: null, speaking: told(empty, 17), now: NOW }))).not.toContain("later story-0017");
  });
});

describe("the suggestion in the daily plan", () => {
  const targets = ["G3", "G4", "G5"].map((code) => ({ code, sessions: [] }));
  const grammar = { kind: "practice", code: "GR1" } as never;
  const offers = extraOffers({ phrases: phrase(1, "2026-12-20"), speaking: empty, now: NOW });
  const total = (plan: PlanStep[]) => plan.reduce((sum, s) => sum + s.minutes, 0);

  it("is at most one, right after the conversation, and within the time", () => {
    for (let minutes = 1; minutes <= 60; minutes++) {
      for (let n = 0; n <= 3; n++) {
        for (const words of [0, 40]) {
          const plan = buildPlan({ targets: targets.slice(0, n), extras: offers, words, grammar, minutes });
          expect(total(plan)).toBeLessThanOrEqual(minutes);
          const at = plan.findIndex((s) => s.kind === "extra");
          if (at < 0) continue;
          expect(plan.filter((s) => s.kind === "extra")).toHaveLength(1);
          expect(at).toBe(plan.length - 1);
          expect(plan[at - 1]!.kind).toBe("conversation");
          expect(plan[0]).toMatchObject({ kind: "warm-up" });
        }
      }
    }
  });

  it("never takes the place of a Target or of grammar", () => {
    for (const minutes of PLAN_MINUTES) {
      const kinds = (plan: PlanStep[]) => plan.filter((s) => s.kind === "target" || s.kind === "grammar" || s.kind === "conversation").map((s) => s.kind);
      expect(kinds(buildPlan({ targets, grammar, extras: offers, minutes }))).toEqual(kinds(buildPlan({ targets, grammar, minutes })));
    }
  });

  it("is there from 15 minutes up in a full session, and not in a short one", () => {
    const has = (minutes: number) => buildPlan({ targets, grammar, extras: offers, minutes }).some((s) => s.kind === "extra");
    expect(PLAN_MINUTES.map(has)).toEqual([false, false, true, true]);
  });

  it("passes over an exercise that does not fit", () => {
    const [retelling, short] = [{ exercise: "retelling", minutes: 4, story: null }, { exercise: "without-word", minutes: 2, story: null }] as const;
    const extra = (minutes: number) => buildPlan({ targets, grammar, extras: [retelling, short], minutes }).find((s) => s.kind === "extra");
    expect(extra(15)).toMatchObject({ offer: short });
    expect(extra(20)).toMatchObject({ offer: retelling });
  });

  it("gives way to Target Checks", () => {
    const checks = [1, 2].map((n) => ({ code: `C${n}`, title: "", status: "consolidating" })) as never;
    const plan = buildPlan({ targets, grammar, checks, extras: offers, minutes: 15 });
    expect(plan.filter((s) => s.kind === "check")).toHaveLength(2);
    expect(plan.some((s) => s.kind === "extra")).toBe(false);
  });
});

describe("what comes next in a list", () => {
  it("starts with what was never done, then what was done longest ago", () => {
    const list = ["a", "b", "c", "d"].map((id) => ({ id }));
    expect(leastRecent(list, { a: "2026-12-20", b: "2026-12-10" }).map((e) => e.id)).toEqual(["c", "d", "b", "a"]);
  });
});

describe("parseSpeaking", () => {
  it("reads back what was stored and refuses anything else", () => {
    const speaking = markDone(told(empty, 1), "cards", "deadline", NOW);
    expect(parseSpeaking(JSON.parse(JSON.stringify(speaking)))).toEqual(speaking);
    for (const bad of [null, {}, { ...speaking, stories: [{}] }, { ...speaking, cards: { a: 1 } }, { ...speaking, schemaVersion: 9 }]) expect(parseSpeaking(bad)).toBeNull();
  });
});
