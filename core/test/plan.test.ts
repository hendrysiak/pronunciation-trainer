import { describe, expect, it } from "vitest";
import {
  buildPlan,
  buildRound,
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
      { kind: "warm-up", minutes: 1, cards: 4, targets: ["G5", "G3"] },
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
      { kind: "warm-up", minutes: 1, cards: 4, targets: [] },
      { kind: "conversation", minutes: 4 },
    ]);
  });

  it("is one round when nothing else fits", () => {
    expect(buildPlan({ targets: three, minutes: 3 })).toEqual([{ kind: "warm-up", minutes: 3, cards: ROUND_CARDS, targets: ["G4", "G5", "G3"] }]);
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
      wordList: loadWordList(wordListJson, catalogue),
      targets: warmUp.targets.map((code) => ({ code, rung: "minimal-pairs" as const })),
      random: () => 0.3,
      count: warmUp.cards,
    });
    expect(round.map((c) => c.target?.code ?? "word")).toEqual(["G5", "G3", "word", "G5"]);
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

  it("uses the built-in ones without a library, in random order", () => {
    const numbers = [0.9, 0.1, 0.5];
    expect(ids(null, () => numbers.shift()!)).toEqual([b, c, a]);
  });
});
