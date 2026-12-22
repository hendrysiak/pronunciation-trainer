import { describe, expect, it } from "vitest";
import { ContentError, PHRASE_SET_SIZE, loadGrammarCatalogue, loadPhraseSets, loadRangeCatalogue, phraseSetItem } from "../src/index";

import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };
import phraseSetsJson from "../../content/phrase-sets.v1.json" with { type: "json" };
import rangeJson from "../../content/range-catalogue.v1.json" with { type: "json" };

const range = loadRangeCatalogue(rangeJson, loadGrammarCatalogue(grammarJson));
const phraseSets = loadPhraseSets(phraseSetsJson, range);

type Json = Record<string, any>;

/** The problems reported for the shipped file after a change to it. */
function problemsAfter(change: (data: Json) => void): readonly string[] {
  const data = JSON.parse(JSON.stringify(phraseSetsJson)) as Json;
  change(data);
  try {
    loadPhraseSets(data, range);
  } catch (e) {
    if (e instanceof ContentError) return e.problems;
    throw e;
  }
  return [];
}

describe("Phrase Sets v1", () => {
  it("has sets of five phrasal verbs or collocations around a topic", () => {
    expect(phraseSets.version).toBe(1);
    expect(phraseSets.source.note).toBe("docs/research/73-phrase-sets.md");
    expect(new Set(phraseSets.sets.map((s) => s.kind))).toEqual(new Set(["phrasal-verb", "collocation"]));
    for (const set of phraseSets.sets) expect(set.items, set.code).toHaveLength(PHRASE_SET_SIZE);
  });

  it("starts from the phrasal verbs named in research note 66", () => {
    const phrases = phraseSets.sets.flatMap((s) => s.items.map((i) => i.phrase));
    for (const phrase of ["figure out", "sort out", "put off", "look into", "catch up", "put up with", "get back to"]) {
      expect(phrases).toContain(phrase);
    }
  });

  it("finds an item by code and refuses an unknown one", () => {
    const item = phraseSets.sets[0]!.items[0]!;
    expect(phraseSetItem(phraseSets, item.code)).toBe(item);
    expect(() => phraseSetItem(phraseSets, "PV9999")).toThrow("No item PV9999 in Phrase Sets v1");
  });
});

describe("loadPhraseSets", () => {
  const phrasalVerbs = phraseSetsJson.sets.findIndex((s) => s.kind === "phrasal-verb");
  const collocations = phraseSetsJson.sets.findIndex((s) => s.kind === "collocation");

  it("reports a set that does not have five items", () => {
    expect(problemsAfter((d) => d.sets[0].items.pop())).toEqual(["phraseSets.sets[0].items: must have 5 items (got 4)"]);
  });

  it("reports a phrase the Range Catalogue already has, whatever its case", () => {
    const problems = problemsAfter((d) => (d.sets[0].items[1].phrase = "End Up"));
    expect(problems).toEqual(['phraseSets.sets[0].items[1].phrase: "End Up" is already RP41 in the Range Catalogue']);
  });

  it("reports duplicate codes and phrases", () => {
    const first = phraseSetsJson.sets[0]!.items[0]!;
    expect(problemsAfter((d) => (d.sets[0].items[1].phrase = first.phrase))).toEqual([
      `phraseSets.sets[0].items[1].phrase: ${JSON.stringify(first.phrase)} is already item ${first.code}`,
    ]);
    expect(problemsAfter((d) => (d.sets[0].items[1].code = first.code))).toEqual([
      `phraseSets.sets[0].items[1].code: duplicate code ${first.code}`,
    ]);
    expect(problemsAfter((d) => (d.sets[1].code = d.sets[0].code))).toEqual(["phraseSets.sets[1].code: duplicate code PS1"]);
  });

  it("requires the Polish wording for a collocation and refuses it for a phrasal verb", () => {
    expect(problemsAfter((d) => delete d.sets[collocations].items[0].polish)).toEqual([
      `phraseSets.sets[${collocations}].items[0].polish: a collocation needs the Polish wording behind the mistake`,
    ]);
    expect(problemsAfter((d) => (d.sets[phrasalVerbs].items[0].polish = "rozgryźć"))).toEqual([
      `phraseSets.sets[${phrasalVerbs}].items[0].polish: only a collocation has this field`,
    ]);
  });

  it("reports a bad kind once, not everything that follows from it", () => {
    expect(problemsAfter((d) => (d.sets[collocations].kind = "idiom"))).toEqual([
      `phraseSets.sets[${collocations}].kind: must be one of phrasal-verb, collocation (got "idiom")`,
    ]);
  });

  it("lists every problem in an item with its path", () => {
    const problems = problemsAfter((d) => {
      const item = d.sets[phrasalVerbs].items[0];
      item.code = "CO900";
      item.cefr = "B9";
      item.explanation = "In English";
      item.examples = ["Only one."];
      item.mistake.right = item.mistake.wrong;
      item.level = "B2";
    });
    const path = `phraseSets.sets[${phrasalVerbs}].items[0]`;
    expect(problems).toEqual([
      `${path}.level: is not a known field`,
      `${path}.code: must be PV followed by a number for a phrasal-verb`,
      `${path}.cefr: must be one of A2, B1, B2, C1, C2 (got "B9")`,
      `${path}.explanation: must be in Polish (no Polish diacritics found)`,
      `${path}.examples: must have at least 2 items`,
      `${path}.mistake: wrong and right must differ`,
    ]);
  });

  it("refuses a file written for another Range Catalogue version", () => {
    expect(problemsAfter((d) => (d.rangeCatalogueVersion = 2))).toEqual([
      "phraseSets.rangeCatalogueVersion: is 2 but the loaded Range Catalogue is v1",
    ]);
  });
});
