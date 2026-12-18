import { describe, expect, it } from "vitest";
import {
  ContentError,
  GRAMMAR_RUNGS,
  PRIORITY_WEIGHT,
  exerciseItemProblems,
  grammarItem,
  grammarPriority,
  loadGrammarCatalogue,
  type ItemPattern,
} from "../src/index";

import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };

// The shipped content, imported as JSON the way the app and the Worker bundle it.
const catalogue = loadGrammarCatalogue(grammarJson);

describe("Grammar Catalogue v1", () => {
  it("loads, with every item of research note 39 in priority order", () => {
    expect(catalogue.version).toBe(1);
    expect(catalogue.source.note).toBe("docs/research/39-grammar-catalogue.md");
    expect(catalogue.items.map((i) => i.code)).toEqual(catalogue.items.map((_, n) => `GR${n + 1}`));
    const weights = catalogue.items.map((i) => PRIORITY_WEIGHT[i.priority]);
    expect(weights).toEqual([...weights].sort((a, b) => b - a));
  });

  it("covers the error types the spec names", () => {
    const titles = catalogue.items.map((i) => i.title.toLowerCase()).join(" | ");
    for (const topic of [
      "article",
      "present perfect",
      "stative",
      "question",
      "preposition",
      "uncountable",
      "conditional",
      "subject",
      "since",
    ]) {
      expect(titles, topic).toContain(topic);
    }
  });

  it("gives every item a priority, a Polish explanation, examples, item patterns and sources", () => {
    for (const item of catalogue.items) {
      expect(item.priority, item.code).toBe(grammarPriority(item.clarity, item.frequency));
      expect(item.explanation, item.code).toMatch(/[ąćęłńóśźż]/i);
      expect(item.examples.length, item.code).toBeGreaterThanOrEqual(2);
      expect(item.patterns.length, item.code).toBeGreaterThanOrEqual(1);
      expect(item.sources.length, item.code).toBeGreaterThan(0);
    }
  });

  it("has patterns for every rung of the Grammar Ladder in every item", () => {
    for (const item of catalogue.items) {
      const rungs = new Set(item.patterns.flatMap((p) => p.rungs));
      expect([...rungs].sort(), item.code).toEqual([...GRAMMAR_RUNGS].sort());
    }
  });

  it("finds an item by code and refuses an unknown one", () => {
    expect(grammarItem(catalogue, "GR1").code).toBe("GR1");
    expect(() => grammarItem(catalogue, "GR99")).toThrow("No item GR99 in Grammar Catalogue v1");
  });
});

describe("grammarPriority", () => {
  it("multiplies impact on clarity by frequency", () => {
    expect(grammarPriority("high", "high")).toBe("high");
    expect(grammarPriority("high", "medium")).toBe("medium-high");
    expect(grammarPriority("medium", "high")).toBe("medium-high");
    expect(grammarPriority("medium", "medium")).toBe("medium");
    expect(grammarPriority("low", "high")).toBe("low-medium");
    expect(grammarPriority("high", "low")).toBe("low-medium");
    expect(grammarPriority("medium", "low")).toBe("low");
    expect(grammarPriority("low", "low")).toBe("low");
  });
});

describe("exerciseItemProblems", () => {
  const choice: ItemPattern = {
    id: "since-for",
    kind: "choice",
    rungs: ["recognise"],
    instruction: "Pick the word that fits.",
    options: ["since", "for"],
    sample: { prompt: "I've worked here ___ 2019.", answer: "since" },
  };

  it("accepts a closed item that fits its pattern", () => {
    expect(exerciseItemProblems(choice, { prompt: "We've known each other ___ ten years.", answer: "for" })).toEqual([]);
  });

  it("refuses a choice item whose answer is not one of the options, or without one gap", () => {
    expect(exerciseItemProblems(choice, { prompt: "I've worked here ___ 2019.", answer: "from" })).toEqual([
      'answer "from" is not one of the options since, for',
    ]);
    expect(exerciseItemProblems(choice, { prompt: "I've worked here since 2019.", answer: "since" })).toEqual([
      "prompt must have exactly one gap ___",
    ]);
  });

  it("reports a malformed generated item instead of throwing", () => {
    expect(exerciseItemProblems(choice, { answer: "since" })).toEqual(["item.prompt: must be a non-empty string"]);
    expect(exerciseItemProblems(choice, { prompt: "I've worked here ___ 2019.", answer: "since", accept: "for" })).toEqual([
      "item.accept: must be an array",
    ]);
    expect(exerciseItemProblems(choice, "since")).toContain("item: must be an object");
  });

  it("refuses a correction item that is already correct", () => {
    const correct: ItemPattern = {
      id: "fix",
      kind: "correct",
      rungs: ["correct", "say"],
      instruction: "Correct the sentence.",
      sample: { prompt: "I have seen him yesterday.", answer: "I saw him yesterday." },
    };
    expect(exerciseItemProblems(correct, { prompt: "I saw him yesterday.", answer: "I saw him yesterday." })).toEqual([
      'answer "I saw him yesterday." must differ from the prompt',
    ]);
    expect(
      exerciseItemProblems(correct, { prompt: "I have seen him yesterday.", answer: "I saw him yesterday.", accept: ["I have seen him yesterday."] }),
    ).toEqual(['answer "I have seen him yesterday." must differ from the prompt']);
  });

  it("asks a transformation for a cue and a free-response prompt for no answer", () => {
    const transform: ItemPattern = {
      id: "t",
      kind: "transform",
      rungs: ["correct"],
      instruction: "Rewrite the sentence with the word given.",
      sample: { prompt: "I started working here in 2019.", cue: "since", answer: "I have worked here since 2019." },
    };
    expect(exerciseItemProblems(transform, { prompt: "I started working here in 2019.", answer: "x" })).toEqual([
      "a transform item needs a cue",
    ]);
    const prompt: ItemPattern = { id: "p", kind: "prompt", rungs: ["use"], instruction: "Answer in 3–4 sentences.", sample: { prompt: "What have you done this week?" } };
    expect(exerciseItemProblems(prompt, { prompt: "What have you done this week?", answer: "I have…" })).toEqual([
      "a prompt item has no answer",
    ]);
  });
});

describe("Grammar Catalogue validation", () => {
  const clone = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
  const items = (c: unknown) => (c as { items: Record<string, unknown>[] }).items;
  const problemsOf = (load: () => unknown): readonly string[] => {
    try {
      load();
    } catch (e) {
      if (e instanceof ContentError) return e.problems;
      throw e;
    }
    throw new Error("expected a ContentError");
  };

  it("refuses a priority that does not follow from clarity and frequency", () => {
    const bad = clone(grammarJson);
    items(bad)[0]!.priority = "low";
    expect(problemsOf(() => loadGrammarCatalogue(bad))).toContainEqual(
      expect.stringMatching(/^grammarCatalogue\.items\[0\]\.priority: must be high/),
    );
  });

  it("reports a bad rating once, without a priority message naming a value nobody wrote", () => {
    const bad = clone(grammarJson);
    items(bad)[0]!.clarity = "hgih";
    const problems = problemsOf(() => loadGrammarCatalogue(bad));
    expect(problems).toContainEqual(expect.stringMatching(/^grammarCatalogue\.items\[0\]\.clarity: must be one of high, medium, low/));
    expect(problems.filter((p) => p.startsWith("grammarCatalogue.items[0].priority"))).toEqual([]);
  });

  it("refuses items out of priority order", () => {
    const bad = clone(grammarJson) as { items: unknown[] };
    bad.items.push(bad.items.shift());
    expect(problemsOf(() => loadGrammarCatalogue(bad))).toContainEqual(expect.stringContaining("not in priority order"));
  });

  it("refuses an explanation with no Polish in it", () => {
    const bad = clone(grammarJson);
    items(bad)[0]!.explanation = "Use the present perfect for unfinished time.";
    expect(problemsOf(() => loadGrammarCatalogue(bad))).toContainEqual(
      "grammarCatalogue.items[0].explanation: must be in Polish (no Polish diacritics found)",
    );
  });

  it("refuses an item whose patterns miss a rung, and a pattern on a rung its kind cannot serve", () => {
    const bad = clone(grammarJson);
    const patterns = items(bad)[0]!.patterns as Record<string, unknown>[];
    const withoutUse = patterns.filter((p) => p.kind !== "prompt");
    items(bad)[0]!.patterns = withoutUse;
    withoutUse[0]!.rungs = ["use"];
    const problems = problemsOf(() => loadGrammarCatalogue(bad));
    expect(problems).toContainEqual("grammarCatalogue.items[0].patterns: no pattern for rung use");
    expect(problems).toContainEqual(expect.stringMatching(/patterns\[0\]\.rungs\[0\]: a .* pattern cannot serve rung use/));
  });

  it("refuses a sample item that does not fit its pattern, with its path", () => {
    const bad = clone(grammarJson);
    const choice = (items(bad)[0]!.patterns as Record<string, unknown>[]).find((p) => p.kind === "choice")!;
    (choice.sample as Record<string, unknown>).answer = "not an option";
    expect(problemsOf(() => loadGrammarCatalogue(bad))).toContainEqual(
      expect.stringMatching(/^grammarCatalogue\.items\[0\]\.patterns\[\d+\]\.sample: answer "not an option" is not one of the options/),
    );
  });

  it("refuses duplicate codes, unknown fields, an example that changes nothing and unknown references, all at once", () => {
    const bad = clone(grammarJson);
    items(bad)[1]!.code = "GR1";
    items(bad)[2]!.example = [];
    (items(bad)[3]!.examples as { wrong: string; right: string }[])[0]!.right = (items(bad)[3]!.examples as { wrong: string }[])[0]!.wrong;
    items(bad)[4]!.sources = [99];
    const problems = problemsOf(() => loadGrammarCatalogue(bad));
    expect(problems).toContainEqual(expect.stringContaining("duplicate code GR1"));
    expect(problems).toContainEqual("grammarCatalogue.items[2].example: is not a known field");
    expect(problems).toContainEqual("grammarCatalogue.items[3].examples[0]: wrong and right must differ");
    expect(problems).toContainEqual(expect.stringContaining("reference 99 is not in grammarCatalogue.references"));
  });
});
