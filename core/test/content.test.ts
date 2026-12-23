import { describe, expect, it } from "vitest";
import {
  AZURE_EN_US_PHONEMES,
  ContentError,
  PRIORITY_WEIGHT,
  checkLexiconCoverage,
  compareWithLexicon,
  loadExerciseSets,
  loadCatalogue,
  loadLexicon,
  loadWordList,
  parseIpa,
  passageCoverage,
  phonemeOpportunities,
  type CatalogueItem,
} from "../src/index";

import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import lexiconJson from "../../content/lexicon/lexicon.v1.json" with { type: "json" };
import supplementJson from "../../content/lexicon/supplement.json" with { type: "json" };
import wordListJson from "../../content/word-list.v1.json" with { type: "json" };
import setsJson from "../../content/exercise-sets.v1.json" with { type: "json" };

// The shipped content, imported as JSON the way the app and the Worker bundle it.
const catalogue = loadCatalogue(catalogueJson);
const wordList = loadWordList(wordListJson, catalogue);
const lexicon = loadLexicon(lexiconJson);

describe("Error Catalogue v1", () => {
  it("has the 20 items of research note 11, in priority order", () => {
    expect(catalogue.version).toBe(1);
    expect(catalogue.items.map((i) => i.code)).toEqual([
      "G1", "G2", "G3", "G4", "G5", "G6", "I1", "G7", "G8", "G9",
      "G10", "A1", "M1", "G11", "R2", "I2", "G12", "R1", "M2", "G13",
    ]);
    const weights = catalogue.items.map((i) => PRIORITY_WEIGHT[i.priority]);
    expect(weights).toEqual([...weights].sort((a, b) => b - a));
  });

  it("marks the items Azure cannot measure reliably as indicative", () => {
    const indicative = catalogue.items.filter((i) => i.measure === "indicative").map((i) => i.code);
    expect(indicative.sort()).toEqual(["A1", "G1", "G13", "I1", "I2", "M1", "M2", "R1", "R2"]);
  });

  it("notes the source of every item and the research note it comes from", () => {
    expect(catalogue.source.note).toBe("docs/research/11-error-catalogue-and-word-list.md");
    for (const item of catalogue.items) expect(item.sources.length, item.code).toBeGreaterThan(0);
  });

  describe("every phoneme detector", () => {
    const phonemeItems = catalogue.items.filter(
      (i): i is CatalogueItem & { detector: { kind: "phoneme" } } => i.detector.kind === "phoneme",
    );

    it.each(phonemeItems.map((i) => [i.code, i] as const))(
      "%s finds an opportunity in each example and in one word of each minimal pair, and none in counter-examples",
      (_, item) => {
        const count = (ipa: string) =>
          ipa.split(" ").reduce((n, word) => n + phonemeOpportunities(item.detector, parseIpa(word)).length, 0);
        for (const pair of item.minimalPairs) {
          expect(count(pair.a.ipa) + count(pair.b.ipa), `${pair.a.word}/${pair.b.word}`).toBeGreaterThan(0);
        }
        for (const example of item.examples.filter((e) => e.ipa !== undefined)) {
          const n = count(example.ipa!);
          if (example.counterExample) expect(n, example.text).toBe(0);
          else expect(n, example.text).toBeGreaterThan(0);
        }
      },
    );
  });
});

describe("phonemeOpportunities", () => {
  const detector = (code: string) => {
    const d = catalogue.items.find((i) => i.code === code)!.detector;
    if (d.kind !== "phoneme") throw new Error(`${code} has no phoneme detector`);
    return d;
  };
  const opportunities = (code: string, ipa: string) =>
    phonemeOpportunities(detector(code), parseIpa(ipa)).map((i) => parseIpa(ipa)[i]!.phoneme);

  it("finds aspiration contexts at the start of a word and before a stressed vowel, but not after /s/", () => {
    expect(opportunities("G1", "ɹɪˈpɑzətɔɹi")).toEqual(["p"]);
    expect(opportunities("G1", "kəmˈpjutɚ")).toEqual(["k"]);
    expect(opportunities("G1", "əˈtæk")).toEqual(["t"]);
    expect(opportunities("G1", "stæk")).toEqual([]);
  });

  it("finds final devoicing only at the end of a word", () => {
    expect(opportunities("G2", "ˈwɪndoʊz")).toEqual(["z"]);
  });

  it("leaves out /ŋ/ before a /g/ or /k/ that belongs to the word", () => {
    expect(opportunities("G8", "ˈsɪŋɚ")).toEqual(["ŋ"]);
    expect(opportunities("G8", "θɪŋk")).toEqual([]);
  });

  it("finds dark /l/ only before a consonant or at the end", () => {
    expect(opportunities("G13", "fʊl")).toEqual(["l"]);
    expect(opportunities("G13", "lʊk")).toEqual([]);
  });
});

describe("Word List v1", () => {
  const measured = wordList.words.filter((w) => !w.reviewOnly);

  it("has the 52 words of research note 11 that a diagnosis measures: 24 IT and 28 everyday", () => {
    expect(wordList.version).toBe(1);
    expect(measured).toHaveLength(52);
    expect(measured.filter((w) => w.tag === "it")).toHaveLength(24);
    expect(measured.filter((w) => w.tag === "everyday")).toHaveLength(28);
  });

  it("has 88 more everyday words, only for reviews", () => {
    const added = wordList.words.filter((w) => w.reviewOnly);
    expect(added).toHaveLength(88);
    expect(added.every((w) => w.tag === "everyday")).toBe(true);
  });

  it("notes where each word comes from", () => {
    const fromResearch = wordList.words.filter((w) => w.basis === "research");
    expect(fromResearch.every((w) => w.sources.length > 0)).toBe(true);
    expect(wordList.words.find((w) => w.word === "foreign")?.sources).toEqual([24]);
  });
});

describe("exercise sets v1", () => {
  const sets = loadExerciseSets(setsJson, catalogue);

  it("agrees with the lexicon on every word and its IPA", () => {
    const problems: string[] = [];
    for (const [code, set] of Object.entries(sets.items)) {
      set.minimalPairs.forEach((pair, i) => {
        for (const side of ["a", "b"] as const) {
          const problem = compareWithLexicon(lexicon, pair[side].word, pair[side].ipa);
          if (problem) problems.push(`${code} minimalPairs[${i}].${side}: ${problem}`);
        }
      });
    }
    expect(problems).toEqual([]);
  });

  it("gives every phoneme item an opportunity in each pair", () => {
    for (const [code, set] of Object.entries(sets.items)) {
      const item = catalogue.items.find((i) => i.code === code)!;
      if (item.detector.kind !== "phoneme") continue;
      const detector = item.detector;
      for (const pair of set.minimalPairs) {
        const n = [pair.a.ipa, pair.b.ipa].reduce((sum, ipa) => sum + phonemeOpportunities(detector, parseIpa(ipa)).length, 0);
        expect(n, `${code} ${pair.a.word}/${pair.b.word}`).toBeGreaterThan(0);
      }
    }
  });

  it("has sentences, shadowing lines and prompts for every item, full of it and covered by the lexicon", () => {
    const problems: string[] = [];
    for (const { code } of catalogue.items) {
      const { sentences, shadowing, prompts } = sets.items[code]!;
      for (const chunk of [...sentences, ...shadowing]) {
        const { counts, missingWords } = passageCoverage({ chunks: [chunk] }, catalogue, lexicon);
        // Prosodic items have one chance in a line; the others at least three in a sentence.
        const wanted = sentences.includes(chunk) && !["I1", "I2", "R1"].includes(code) ? 3 : 1;
        if (counts[code]! < wanted) problems.push(`${code}: ${counts[code]} in "${chunk.text}"`);
        if (missingWords.length > 0) problems.push(`${code}: not in the lexicon: ${missingWords.join(", ")}`);
      }
      const all = [...sentences.map((c) => c.text), ...shadowing.map((c) => c.text), ...prompts];
      if (new Set(all).size !== all.length) problems.push(`${code}: a line twice`);
    }
    expect(problems).toEqual([]);
  });
});

describe("lexicon v1", () => {
  it("covers every Word List word and every catalogue example, with the same IPA and primary stress", () => {
    expect(checkLexiconCoverage(lexicon, catalogue, wordList)).toEqual([]);
  });

  it("holds every reviewed addition, so it was rebuilt after the last supplement change", () => {
    for (const { word, pronunciations } of supplementJson.entries) {
      expect(lexicon.entries.get(word), word).toEqual(expect.arrayContaining(pronunciations));
    }
  });

  it("uses only Azure's en-US phonemes", () => {
    // loadLexicon already refuses anything else; this guards the converter's output size too.
    expect(lexicon.size).toBeGreaterThan(120_000);
    const used = new Set<string>();
    for (const variants of lexicon.entries.values()) {
      for (const v of variants) for (const t of v.split(" ")) used.add(t.replace(/^[ˈˌ]/, ""));
    }
    expect([...used].sort()).toEqual([...AZURE_EN_US_PHONEMES].sort());
  });
});

describe("loading malformed content fails loudly", () => {
  const clone = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
  const items = (c: unknown) => (c as { items: Record<string, unknown>[] }).items;
  const problemsOf = (load: () => unknown): readonly string[] => {
    try {
      load();
    } catch (e) {
      expect(e).toBeInstanceOf(ContentError);
      return (e as ContentError).problems;
    }
    throw new Error("expected a ContentError");
  };

  it("names a symbol outside Azure's en-US set, with its path", () => {
    const bad = clone(catalogueJson);
    (items(bad)[0]!.minimalPairs as { a: { ipa: string } }[])[0]!.a.ipa = "pʰɪn";
    expect(problemsOf(() => loadCatalogue(bad))).toEqual([
      expect.stringMatching(/^catalogue\.items\[0\]\.minimalPairs\[0\]\.a\.ipa: "ʰ" in "pʰɪn"/),
    ]);
  });

  it("refuses a hard item without a phoneme detector", () => {
    const bad = clone(catalogueJson);
    const a1 = items(bad).find((i) => i.code === "A1")!;
    a1.measure = "hard";
    expect(problemsOf(() => loadCatalogue(bad))).toContainEqual(expect.stringContaining("a hard item needs a phoneme detector"));
  });

  it("refuses a substitution for a phoneme the detector never targets", () => {
    const bad = clone(catalogueJson);
    const g3 = items(bad).find((i) => i.code === "G3")!;
    (g3.detector as { errors: { substitutions: Record<string, string[]> } }).errors.substitutions["æ"] = ["ɛ"];
    expect(problemsOf(() => loadCatalogue(bad))).toContainEqual(expect.stringContaining("/æ/ is not a target phoneme"));
  });

  it("refuses duplicate codes, unknown fields, missing detectors and unknown references, all at once", () => {
    const bad = clone(catalogueJson);
    items(bad)[1]!.code = "G1";
    items(bad)[2]!.minimalPair = [];
    delete items(bad)[3]!.detector;
    items(bad)[4]!.sources = [99];
    const problems = problemsOf(() => loadCatalogue(bad));
    expect(problems).toContainEqual(expect.stringContaining("duplicate code G1"));
    expect(problems).toContainEqual("catalogue.items[2].minimalPair: is not a known field");
    expect(problems).toContainEqual("catalogue.items[3].detector: must be an object");
    expect(problems).toContainEqual(expect.stringContaining("reference 99 is not in catalogue.references"));
  });

  it("refuses a code that does not fit its area", () => {
    const bad = clone(catalogueJson);
    items(bad)[0]!.area = "intonation";
    expect(problemsOf(() => loadCatalogue(bad))).toContainEqual(expect.stringContaining("G1 does not fit area intonation"));
  });

  it("refuses a Word List entry with an unknown code, a research word without a source, or a bad tag", () => {
    const bad = clone(wordListJson) as { words: Record<string, unknown>[] };
    bad.words[0]!.codes = ["G99"];
    bad.words[1]!.basis = "research";
    bad.words[2]!.tag = "work";
    const problems = problemsOf(() => loadWordList(bad, catalogue));
    expect(problems).toContainEqual(expect.stringContaining("G99 is not in Error Catalogue v1"));
    expect(problems).toContainEqual("wordList.words[1].sources: a research word needs at least one source");
    expect(problems).toContainEqual(expect.stringMatching(/^wordList\.words\[2\]\.tag: must be one of it, everyday/));
  });

  it("refuses a Word List made for another catalogue version", () => {
    const bad = clone(wordListJson) as { catalogueVersion: number };
    bad.catalogueVersion = 2;
    expect(problemsOf(() => loadWordList(bad, catalogue))).toContainEqual(expect.stringContaining("loaded Error Catalogue is v1"));
  });

  it("refuses a lexicon entry with a phoneme outside the set or stress on a consonant", () => {
    const bad = { version: 1, phonemeSet: "azure-en-us-ipa", entries: { pair: ["p ˈɛ r"], dog: ["ˈd ɔ g"] } };
    expect(problemsOf(() => loadLexicon(bad))).toEqual([
      'lexicon.entries["pair"][0]: "r" in "p ˈɛ r" is not an Azure en-US phoneme',
      'lexicon.entries["dog"][0]: a stress mark on consonant "d" in "ˈd ɔ g"',
    ]);
  });
});
