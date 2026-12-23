import { describe, expect, it } from "vitest";
import {
  addScenarios,
  addTalk,
  emptyLibrary,
  InvalidSubmission,
  libraryView,
  loadGrammarCatalogue,
  loadRangeCatalogue,
  loadBehaviours,
  loadPhraseSets,
  loadScenarios,
  MAX_TOPIC_LENGTH,
  parseLibrary,
  parseTopic,
  parseTurnRequest,
  readScenarios,
  removeScenario,
  SCENARIO_TEXT_LIMITS,
  suggestionsDue,
  type OwnScenario,
  type ScenarioOrigin,
} from "../src/index";
import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };
import behavioursJson from "../../content/partner-behaviours.v1.json" with { type: "json" };
import phraseSetsJson from "../../content/phrase-sets.v1.json" with { type: "json" };
import rangeJson from "../../content/range-catalogue.v1.json" with { type: "json" };
import scenariosJson from "../../content/scenarios.v1.json" with { type: "json" };

const text = { title: "Asking for a raise", brief: "Ask for it.", partner: "Tom, your manager.", opening: "You wanted to talk?" };
const own = (id: string, origin: ScenarioOrigin = "suggestion"): OwnScenario => ({
  ...text, id, title: id, area: "work", origin, topic: null, createdAt: "2026-12-22T10:00:00Z", promptVersion: 1, model: "m", removed: false,
});
const talk = (id: string, scenarioId: string) => ({ id, scenarioId, title: scenarioId, at: "2026-12-22T10:00:00Z" });

describe("the scenario library", () => {
  it("keeps three suggestions waiting: one that is tried or removed makes room for a new one", () => {
    let library = emptyLibrary("learner-1");
    expect(suggestionsDue(library)).toBe(3);
    library = addScenarios(library, [own("a"), own("b"), own("c")]);
    expect(suggestionsDue(library)).toBe(0);
    library = addTalk(library, talk("t1", "a"));
    expect(suggestionsDue(library)).toBe(1);
    library = removeScenario(library, "b");
    expect(suggestionsDue(library)).toBe(2);
  });

  it("adds no more suggestions than are due, but always the Learner's own topic", () => {
    const full = addScenarios(emptyLibrary("learner-1"), ["a", "b", "c", "d"].map((id) => own(id)));
    expect(full.scenarios.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(addScenarios(full, [own("e"), own("mine", "topic")]).scenarios.map((s) => s.id)).toEqual(["a", "b", "c", "mine"]);
  });

  it("counts a conversation once, also when it is sent again, and shows the newest first", () => {
    let library = addScenarios(emptyLibrary("learner-1"), [own("a"), own("b"), own("c")]);
    library = addTalk(addTalk(addTalk(library, talk("t1", "a")), talk("t1", "a")), talk("t2", "stand-up"));
    const view = libraryView(removeScenario(library, "b"));
    expect(view.talkCounts).toEqual({ a: 1, "stand-up": 1 });
    expect(view.scenarios.map((s) => s.id)).toEqual(["c", "a"]);
  });

  it("reads back what it stored, and nothing else", () => {
    const library = addTalk(addScenarios(emptyLibrary("learner-1"), [own("a")]), talk("t1", "a"));
    expect(parseLibrary(JSON.parse(JSON.stringify(library)))).toEqual(library);
    for (const bad of [null, {}, { ...library, talks: null }, { ...library, scenarios: [{ id: "a" }] }]) expect(parseLibrary(bad)).toBeNull();
  });
});

describe("readScenarios", () => {
  const good = { area: "work", ...text };
  it("keeps complete scenarios and drops broken, too long and repeated ones", () => {
    const answer = {
      scenarios: [
        good,
        { ...good, title: "asking for a RAISE!" },
        { ...good, title: "Daily stand-up" },
        { ...good, title: "No opening", opening: " " },
        { ...good, title: "Sport", area: "sport" },
        { ...good, title: "Long", partner: "a".repeat(SCENARIO_TEXT_LIMITS.partner + 1) },
        null,
      ],
    };
    expect(readScenarios(answer, ["Daily Stand-Up"])).toEqual([good]);
    expect(readScenarios("nope")).toEqual([]);
  });
});

describe("parseTopic", () => {
  it("reads the topic and refuses an empty or too long one", () => {
    expect(parseTopic({ topic: " jutro mam rozmowę o podwyżce " })).toBe("jutro mam rozmowę o podwyżce");
    for (const bad of [{ topic: " " }, { topic: "a".repeat(MAX_TOPIC_LENGTH + 1) }, { topic: "x", model: "y" }, null]) {
      expect(() => parseTopic(bad)).toThrow(InvalidSubmission);
    }
  });
});

describe("a turn in a scenario Claude wrote", () => {
  const grammar = loadGrammarCatalogue(grammarJson);
  const range = loadRangeCatalogue(rangeJson, grammar);
  const content = { scenarios: loadScenarios(scenariosJson), behaviours: loadBehaviours(behavioursJson), range, grammar, phraseSets: loadPhraseSets(phraseSetsJson, range) };
  const history = [{ speaker: "partner", text: text.opening }, { speaker: "learner", text: "Yes, I did." }];
  it("carries the scenario's text itself", () => {
    expect(parseTurnRequest({ scenario: text, history }, content).scenario).toEqual(text);
    for (const bad of [{ history }, { scenario: text, scenarioId: "stand-up", history }, { scenario: { ...text, partner: "" }, history }, { scenario: { ...text, extra: "x" }, history }]) {
      expect(() => parseTurnRequest(bad, content)).toThrow(InvalidSubmission);
    }
  });
});
