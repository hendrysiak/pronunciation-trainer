import { describe, expect, it } from "vitest";
import {
  buildPlan,
  buildRound,
  emptyWords,
  listedWords,
  loadCatalogue,
  loadExerciseSets,
  loadScenarios,
  loadWordList,
  PLAN_MINUTES,
  planProgress,
  ROUND_CARDS,
  scenarioQueue,
  type ActiveTarget,
  type OwnScenario,
  type PlanStep,
  type TargetView,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import setsJson from "../../content/exercise-sets.v1.json" with { type: "json" };
import scenariosJson from "../../content/scenarios.v1.json" with { type: "json" };
import wordListJson from "../../content/word-list.v1.json" with { type: "json" };

/** An active Target whose latest session was on this December day; null when it has none. */
function target(code: string, day: number | null): Pick<ActiveTarget, "code" | "sessions"> {
  const at = `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`;
  return { code, sessions: day === null ? [] : [{ id: `${code}-session`, at, rung: "minimal-pairs", score: 70, passed: false }] };
}

const three = [target("G3", 22), target("G4", 20), target("G5", 21)];
const outline = (plan: PlanStep[]) => plan.map((s) => (s.kind === "target" ? s.code : s.kind));
const total = (plan: PlanStep[]) => plan.reduce((sum, s) => sum + s.minutes, 0);

describe("buildPlan", () => {
  it("fits 5 minutes: a short warm-up and the Target practised longest ago", () => {
    const plan = buildPlan({ targets: three, minutes: 5 });
    expect(plan).toEqual([
      { kind: "warm-up", minutes: 1, cards: 4, words: 0, targets: ["G5", "G3"] },
      { kind: "target", minutes: 4, code: "G4" },
    ]);
  });

  it("adds the conversation next, then the other Targets", () => {
    expect(outline(buildPlan({ targets: three, minutes: 10 }))).toEqual(["warm-up", "G4", "conversation"]);
    expect(outline(buildPlan({ targets: three, minutes: 15 }))).toEqual(["warm-up", "G4", "G5", "conversation"]);
    expect(outline(buildPlan({ targets: three, minutes: 20 }))).toEqual(["warm-up", "G4", "G5", "G3", "conversation"]);
  });

  it("starts with a Target never practised, and keeps the given order in a tie", () => {
    expect(outline(buildPlan({ targets: [...three, target("G6", null)], minutes: 5 }))).toEqual(["warm-up", "G6"]);
    const fresh = [target("G8", null), target("G7", null)];
    expect(outline(buildPlan({ targets: fresh, minutes: 15 }))).toEqual(["warm-up", "G8", "G7", "conversation"]);
  });

  it("uses exactly the time offered, whatever the number of Targets", () => {
    for (const minutes of PLAN_MINUTES) {
      for (const targets of [three, three.slice(0, 2)]) expect(total(buildPlan({ targets, minutes }))).toBe(minutes);
    }
  });

  it("never goes over the time, and keeps the conversation within bounds", () => {
    for (let minutes = 1; minutes <= 60; minutes++) {
      for (let n = 0; n <= 3; n++) {
        const plan = buildPlan({ targets: three.slice(0, n), minutes });
        expect(total(plan)).toBeLessThanOrEqual(minutes);
        const talk = plan.find((s) => s.kind === "conversation");
        if (talk) expect(talk.minutes).toBeGreaterThanOrEqual(4);
        if (talk) expect(talk.minutes).toBeLessThanOrEqual(10);
      }
    }
  });

  it("works before the first diagnosis, without Targets", () => {
    expect(buildPlan({ targets: [], minutes: 5 })).toEqual([
      { kind: "warm-up", minutes: 1, cards: 4, words: 0, targets: [] },
      { kind: "conversation", minutes: 4, focusItems: [] },
    ]);
  });

  it("is one round when nothing else fits", () => {
    expect(buildPlan({ targets: three, minutes: 3 })).toEqual([{ kind: "warm-up", minutes: 3, cards: ROUND_CARDS, words: 0, targets: ["G4", "G5", "G3"] }]);
  });

  it("brings Focus Items into the conversation and adds no step or time for them", () => {
    const focusItems = ["RS1", "RP2"];
    for (const minutes of PLAN_MINUTES) {
      for (const targets of [three, []]) {
        const plan = buildPlan({ targets, focusItems, minutes });
        const without = buildPlan({ targets, minutes });
        expect(plan).toEqual(without.map((s) => (s.kind === "conversation" ? { ...s, focusItems } : s)));
      }
    }
  });

  it("leaves Focus Items out of the 5 minutes unless there is a conversation", () => {
    const carried = (targets: typeof three) => buildPlan({ targets, focusItems: ["RS1"], minutes: 5 }).flatMap((s) => (s.kind === "conversation" ? s.focusItems : []));
    expect(carried(three)).toEqual([]);
    expect(carried([])).toEqual(["RS1"]);
  });

  it("does not change the Targets it is given", () => {
    const given = [...three];
    buildPlan({ targets: given, minutes: 20 });
    expect(given).toEqual(three);
  });

  it("gives a warm-up that a round can be built from", () => {
    const catalogue = loadCatalogue(catalogueJson);
    const [warmUp] = buildPlan({ targets: three, minutes: 5 });
    if (warmUp?.kind !== "warm-up") throw new Error("no warm-up");
    const round = buildRound({
      catalogue,
      sets: loadExerciseSets(setsJson, catalogue),
      words: listedWords(loadWordList(wordListJson, catalogue), emptyWords("learner-1")),
      wordsFirst: warmUp.words,
      targets: warmUp.targets.map((code) => ({ code, rung: "minimal-pairs" as const })),
      random: () => 0.3,
      count: warmUp.cards,
    });
    expect(round.map((c) => c.target?.code ?? "word")).toEqual(["G5", "G3", "G5", "G3"]);
  });

  describe("with due words", () => {
    const warmUp = (words: number, minutes: number, targets = three) => {
      const step = buildPlan({ targets, words, minutes })[0]!;
      if (step.kind !== "warm-up") throw new Error("no warm-up");
      return step;
    };

    it("reviews them in the warm-up, ahead of the Targets' cards", () => {
      expect(warmUp(2, 5)).toMatchObject({ minutes: 1, cards: 4, words: 2, targets: ["G5", "G3"] });
      expect(warmUp(30, 5)).toMatchObject({ minutes: 1, cards: 4, words: 4 });
    });

    it("gives them the time that is spare, up to 15 words", () => {
      expect(warmUp(8, 15)).toMatchObject({ minutes: 2, words: 8 });
      expect(warmUp(30, 15)).toMatchObject({ minutes: 3, cards: 12, words: 12 });
      expect(warmUp(30, 20)).toMatchObject({ minutes: 4, cards: 15, words: 15 });
      expect(warmUp(30, 20, [])).toMatchObject({ minutes: 4, cards: 15, words: 15 });
    });

    it("still keeps within the time, with the Targets and the conversation", () => {
      for (const minutes of PLAN_MINUTES) {
        const plan = buildPlan({ targets: three, words: 30, minutes });
        expect(total(plan)).toBe(minutes);
        expect(outline(plan).filter((s) => s !== "warm-up")).toEqual(outline(buildPlan({ targets: three, minutes })).filter((s) => s !== "warm-up"));
      }
    });
  });

  it("warms up with the session's own Targets when there is nothing else", () => {
    expect(buildPlan({ targets: [target("G3", 22)], minutes: 10 })[0]).toMatchObject({ kind: "warm-up", words: 0, targets: ["G3"] });
  });
});

function view(code: string, changes: Partial<TargetView> = {}): TargetView {
  return {
    code, title: code, measure: "hard", rung: "minimal-pairs", rungNumber: 1, rungCount: 4, threshold: 80, score: null,
    passedInARow: 0, sessionCount: 0, roundCards: 0, since: "2026-12-18T10:00:00.000Z", demoted: false, ...changes,
  };
}

describe("planProgress", () => {
  const changes = (before: TargetView[], after: TargetView[]) => planProgress(before, after).map((p) => [p.target.code, p.change]);

  it("tells practised Targets from untouched ones, whether by a session or by cards", () => {
    const before = [view("G3"), view("G4"), view("G5")];
    const after = [view("G3", { sessionCount: 1, score: 84 }), view("G4", { roundCards: 2 }), view("G5")];
    expect(changes(before, after)).toEqual([["G3", "practised"], ["G4", "practised"], ["G5", "none"]]);
    expect(planProgress(before, after)[0]!.target.score).toBe(84);
  });

  it("shows a promotion, a finished ladder and the Target that took the free place", () => {
    const before = [view("G3"), view("G4", { rung: "free-response", rungNumber: 4 })];
    const after = [view("G3", { rung: "reading-aloud", rungNumber: 2, sessionCount: 1 }), view("G6")];
    expect(changes(before, after)).toEqual([["G3", "moved-up"], ["G4", "finished"], ["G6", "started"]]);
  });
});

describe("planProgress after checks", () => {
  it("tells a Target that came back or moved down from the others", () => {
    const before = [view("G3", { rung: "shadowing", rungNumber: 3 })];
    const after = [view("G3", { rung: "reading-aloud", rungNumber: 2 }), view("G4", { demoted: true })];
    expect(planProgress(before, after).map((p) => p.change)).toEqual(["moved-down", "returned"]);
  });
});

describe("scenarioQueue", () => {
  const builtIn = loadScenarios(scenariosJson).scenarios.slice(0, 3);
  const [a, b, c] = builtIn.map((s) => s.id) as [string, string, string];
  const own = (id: string): OwnScenario => ({
    ...loadScenarios(scenariosJson).scenarios[0]!, id, title: id, origin: "suggestion", topic: null,
    createdAt: "2026-12-20T10:00:00.000Z", promptVersion: 1, model: "test", removed: false,
  });
  const ids = (library: Parameters<typeof scenarioQueue>[1], random = () => 0.5) => scenarioQueue(builtIn, library, random).map((s) => s.id);

  it("starts with the Learner's own untried scenarios, then the least talked through", () => {
    const library = { scenarios: [own("tried"), own("new")], talkCounts: { tried: 1, [a]: 2, [c]: 1 } };
    expect(ids(library)).toEqual(["new", b, "tried", c, a]);
  });

  it("never brings a difficult talk", () => {
    const { scenarios } = loadScenarios(scenariosJson);
    const queue = scenarioQueue(scenarios, null, () => 0.5);
    expect(queue.length).toBeGreaterThan(20);
    expect(queue.some((s) => s.area === "difficult")).toBe(false);
  });

  it("uses the built-in ones without a library, in random order", () => {
    const numbers = [0.9, 0.1, 0.5];
    expect(ids(null, () => numbers.shift()!)).toEqual([b, c, a]);
  });
});

describe("the grammar step", () => {
  const grammar = { kind: "practice", code: "GR1" } as const;
  const plan = (minutes: number, targets = three) => buildPlan({ targets, minutes, grammar });

  it("takes 15 to 20% of the session, before the conversation", () => {
    expect(outline(plan(15))).toEqual(["warm-up", "G4", "grammar", "conversation"]);
    expect(outline(plan(20))).toEqual(["warm-up", "G4", "G5", "grammar", "conversation"]);
    for (const minutes of [15, 20]) {
      const steps = plan(minutes);
      const share = steps.find((s) => s.kind === "grammar")!.minutes / minutes;
      expect(share).toBeGreaterThanOrEqual(0.15);
      expect(share).toBeLessThanOrEqual(0.2);
      expect(total(steps)).toBeLessThanOrEqual(minutes);
    }
  });

  it("is left out of shorter sessions, where it would crowd out pronunciation", () => {
    for (const minutes of [5, 10]) expect(plan(minutes)).toEqual(buildPlan({ targets: three, minutes }));
  });

  it("is left out when there is nothing to practise, and stays without pronunciation Targets", () => {
    expect(outline(buildPlan({ targets: three, minutes: 15, grammar: null }))).not.toContain("grammar");
    expect(outline(plan(15, []))).toEqual(["warm-up", "grammar", "conversation"]);
  });
});

describe("the Vocabulary List in the plan", () => {
  const steps = (minutes: number, vocabulary: number, targets = three) => buildPlan({ targets, minutes, vocabulary });
  it("takes a minute from the warm-up or from spare time, never from a Target or the conversation", () => {
    expect(steps(5, 10)).toEqual(steps(5, 0));
    expect(outline(steps(10, 10))).toEqual(["warm-up", "vocabulary", "G4", "conversation"]);
    expect(steps(10, 10).find((s) => s.kind === "vocabulary")).toEqual({ kind: "vocabulary", minutes: 1, cards: 6 });
    expect(steps(20, 4, three.slice(0, 1)).find((s) => s.kind === "vocabulary")).toMatchObject({ minutes: 1, cards: 4 });
    expect(steps(20, 9, three.slice(0, 1)).find((s) => s.kind === "vocabulary")).toMatchObject({ minutes: 2, cards: 9 });
    for (const minutes of PLAN_MINUTES) expect(total(steps(minutes, 9))).toBe(minutes);
  });
});
