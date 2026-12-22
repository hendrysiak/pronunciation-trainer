import { describe, expect, it } from "vitest";
import {
  ContentError,
  PRIORITY_WEIGHT,
  containsForm,
  loadGrammarCatalogue,
  loadRangeCatalogue,
  rangeItem,
  rangePriority,
} from "../src/index";

import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };
import rangeJson from "../../content/range-catalogue.v1.json" with { type: "json" };

// The shipped content, imported as JSON the way the app and the Worker bundle it.
const grammar = loadGrammarCatalogue(grammarJson);
const catalogue = loadRangeCatalogue(rangeJson, grammar);

describe("Range Catalogue v1", () => {
  it("loads, in priority order, with phrases and structures", () => {
    expect(catalogue.version).toBe(1);
    expect(catalogue.source.note).toBe("docs/research/66-range-catalogue.md");
    const weights = catalogue.items.map((i) => PRIORITY_WEIGHT[i.priority]);
    expect(weights).toEqual([...weights].sort((a, b) => b - a));
    expect(new Set(catalogue.items.map((i) => i.kind))).toEqual(new Set(["phrase", "structure"]));
  });

  it("covers what Łukasz named", () => {
    const titles = catalogue.items.map((i) => i.title.toLowerCase()).join(" | ");
    for (const topic of [
      "here and there",
      "back and forth",
      "pros and cons",
      "third conditional",
      "mixed conditional",
      "past perfect continuous",
      "future perfect",
      "should have",
      "might have",
      "must have",
      "would",
    ]) {
      expect(titles, topic).toContain(topic);
    }
  });

  it("shows every form of a phrase in an example, or marks it as a variant", () => {
    for (const item of catalogue.items.filter((i) => i.kind === "phrase")) {
      expect(item.forms!.length, item.code).toBeGreaterThan(0);
      for (const form of item.forms!) {
        expect(form.variant === true || item.examples.some((e) => containsForm(e, form.text)), `${item.code} ${form.text}`).toBe(true);
      }
    }
  });

  it("links only to Grammar Catalogue items that exist", () => {
    const codes = grammar.items.map((i) => i.code);
    const links = catalogue.items.flatMap((i) => i.grammarCode ?? []);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(codes).toContain(link);
  });

  it("finds an item by code and refuses an unknown one", () => {
    const { code } = catalogue.items[0]!;
    expect(rangeItem(catalogue, code)).toBe(catalogue.items[0]);
    expect(() => rangeItem(catalogue, "RP9999")).toThrow("No item RP9999 in Range Catalogue v1");
  });
});

describe("rangePriority", () => {
  it("multiplies usefulness by how likely a Polish speaker is to avoid the item", () => {
    expect(rangePriority("high", "high")).toBe("high");
    expect(rangePriority("high", "medium")).toBe("medium-high");
    expect(rangePriority("medium", "medium")).toBe("medium");
    expect(rangePriority("low", "medium")).toBe("low");
  });
});

describe("containsForm", () => {
  it("ignores case, punctuation, hyphens and quote style", () => {
    expect(containsForm("Back-and-forth, all day long.", "back and forth")).toBe(true);
    expect(containsForm("Well, as far as I’m aware, no.", "as far as I'm aware")).toBe(true);
  });

  it("matches whole words in order only", () => {
    expect(containsForm("We bend upwards here.", "end up")).toBe(false);
    expect(containsForm("Go forth and back.", "back and forth")).toBe(false);
    expect(containsForm("", "end up")).toBe(false);
  });

  it("lets a slot stand for one to six words", () => {
    expect(containsForm("I took it for granted.", "took … for granted")).toBe(true);
    expect(containsForm("I took all of my old colleagues for granted.", "took … for granted")).toBe(true);
    expect(containsForm("I took for granted that it works.", "took … for granted")).toBe(false);
    expect(containsForm("I took one two three four five six seven for granted.", "took … for granted")).toBe(false);
  });

  it("does not match across the end of a sentence", () => {
    expect(containsForm("Is it safe? No. Wonder why.", "no wonder")).toBe(false);
    expect(containsForm("I take it. Later we paid for granted.", "take … for granted")).toBe(false);
    expect(containsForm("It crashed. No wonder! It was version 2.0 again.", "no wonder")).toBe(true);
  });

  it("skips a pause the transcript marks with an ellipsis", () => {
    expect(containsForm("It went back … and forth.", "back and forth")).toBe(true);
  });
});

describe("Range Catalogue validation", () => {
  type Item = Record<string, unknown>;
  const broken = (change: (items: Item[], root: Item) => void): readonly string[] => {
    const bad = JSON.parse(JSON.stringify(rangeJson)) as Item & { items: Item[] };
    change(bad.items, bad);
    try {
      loadRangeCatalogue(bad, grammar);
    } catch (e) {
      if (e instanceof ContentError) return e.problems;
      throw e;
    }
    throw new Error("expected a ContentError");
  };
  const at = (kind: string) => rangeJson.items.findIndex((i) => i.kind === kind);
  const phrase = at("phrase");
  const structure = at("structure");

  it("refuses a form that no example shows, unless it is a variant", () => {
    expect(broken((items) => (items[phrase]!.forms = [{ text: "never shown" }, { text: "also unseen", variant: true }]))).toEqual([
      `rangeCatalogue.items[${phrase}].forms[0].text: "never shown" is in none of the examples and is not marked as a variant`,
    ]);
  });

  it("refuses a phrase without forms, a structure with forms, and a form that starts or ends with a slot", () => {
    expect(broken((items) => delete items[phrase]!.forms)).toEqual([`rangeCatalogue.items[${phrase}].forms: a phrase needs at least one form`]);
    expect(broken((items) => (items[structure]!.forms = [{ text: "x", variant: true }]))).toEqual([
      `rangeCatalogue.items[${structure}].forms: a structure has no forms`,
    ]);
    expect(broken((items) => (items[phrase]!.forms = [{ text: "take …", variant: true }]))).toEqual([
      `rangeCatalogue.items[${phrase}].forms[0].text: must start and end with a word, not …`,
    ]);
  });

  it("refuses a link to a grammar item that does not exist, and another Grammar Catalogue version", () => {
    const problems = broken((items, root) => {
      items[0]!.grammarCode = "GR99";
      root.grammarCatalogueVersion = 2;
    });
    expect(problems).toEqual([
      "rangeCatalogue.grammarCatalogueVersion: is 2 but the loaded Grammar Catalogue is v1",
      "rangeCatalogue.items[0].grammarCode: GR99 is not in Grammar Catalogue v1",
    ]);
  });

  it("refuses a priority that does not follow from the ratings, and items out of order", () => {
    expect(broken((items) => (items[0]!.priority = "low"))).toEqual([expect.stringMatching(/^rangeCatalogue\.items\[0\]\.priority: must be high/)]);
    expect(broken((items) => items.push(items.shift()!))).toContainEqual(expect.stringContaining("not in priority order"));
  });

  it("reports a bad rating or kind once, without messages about its fallback value", () => {
    expect(broken((items) => (items[0]!.usefulness = "hgih"))).toEqual([
      expect.stringMatching(/^rangeCatalogue\.items\[0\]\.usefulness: must be one of high, medium, low/),
    ]);
    expect(broken((items) => (items[structure]!.kind = "strcture"))).toEqual([expect.stringContaining("must be one of phrase, structure")]);
  });

  it("lists every problem of a malformed file at once", () => {
    const problems = broken((items) => {
      items[1]!.code = items[0]!.code;
      items[2]!.example = [];
      items[3]!.explanation = "In English only.";
      items[4]!.misuses = [{ wrong: "same", right: "same" }];
      items[5]!.sources = [99];
      items[6]!.cefr = "A2";
      items[7]!.examples = ["Only one."];
    });
    for (const expected of [
      "duplicate code",
      "items[2].example: is not a known field",
      "items[3].explanation: must be in Polish",
      "items[4].misuses[0]: wrong and right must differ",
      "items[5].sources[0]: reference 99 is not in rangeCatalogue.references",
      "items[6].cefr: must be one of B1, B2, C1, C2",
      "items[7].examples: must have at least 3 items",
    ]) {
      expect(problems).toContainEqual(expect.stringContaining(expected));
    }
  });
});
