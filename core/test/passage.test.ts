import { describe, expect, it } from "vitest";
import {
  ContentError,
  diagnosticPassageProblems,
  loadCatalogue,
  loadLexicon,
  loadPassage,
  MAX_CHUNK_SENTENCES,
  MIN_PASSAGE_OPPORTUNITIES,
  passageCoverage,
  sentencesOf,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import lexiconJson from "../../content/lexicon/lexicon.v1.json" with { type: "json" };
import passageJson from "../../content/diagnostic-passage.v1.json" with { type: "json" };

const catalogue = loadCatalogue(catalogueJson);
const lexicon = loadLexicon(lexiconJson);
const chunk = (text: string, annotations: { type: string; at: string }[] = []) => ({ text, annotations });
const passage = (...chunks: ReturnType<typeof chunk>[]) => loadPassage({ version: 1, catalogueVersion: 1, title: "t", chunks }, catalogue);

describe("passageCoverage", () => {
  it("counts opportunities per item from the lexicon and the annotations", () => {
    const { counts, missingWords } = passageCoverage(
      passage(chunk("Did the big bag stop at the bed?", [{ type: "yes-no-question", at: "Did the big bag stop at the bed" }])),
      catalogue,
      lexicon,
    );
    expect(missingWords).toEqual([]);
    expect(counts.G2).toBe(4); // big, bag, bed, and the final /d/ of "did"
    expect(counts.G4).toBe(2); // bag, and "at" in its dictionary form
    expect(counts.G3).toBe(2); // did, big
    expect(counts.R2).toBe(3); // the, at, the — the last word is not a weak-form chance
    expect(counts.M1).toBe(1); // stop_at
    expect(counts.I2).toBe(1); // the yes/no question
    expect(counts.I1).toBe(0);
    expect(Object.keys(counts)).toHaveLength(catalogue.items.length);
  });

  it("lists words the lexicon lacks", () => {
    expect(passageCoverage(passage(chunk("The kubectlx failed.")), catalogue, lexicon).missingWords).toEqual(["kubectlx"]);
  });

  it("reports thin items and unknown words as problems", () => {
    const problems = diagnosticPassageProblems(passage(chunk("Think.")), catalogue, lexicon);
    expect(problems.some((p) => p.startsWith("G11 ") && p.includes(`needs ${MIN_PASSAGE_OPPORTUNITIES}`))).toBe(true);
  });
});

describe("Diagnostic Passage v1", () => {
  const v1 = loadPassage(passageJson, catalogue);

  it("gives every catalogue item at least 3 opportunities, with every word in the lexicon", () => {
    expect(diagnosticPassageProblems(v1, catalogue, lexicon)).toEqual([]);
  });

  it("is split into recordable chunks of a sentence or two", () => {
    for (const c of v1.chunks) expect(sentencesOf(c.text).length, c.text).toBeLessThanOrEqual(MAX_CHUNK_SENTENCES);
    expect(v1.version).toBe(1);
  });
});

describe("loadPassage", () => {
  it("refuses an annotation not in its chunk, a chunk of three sentences and another catalogue version", () => {
    const bad = {
      version: 1,
      catalogueVersion: 2,
      title: "t",
      chunks: [chunk("One. Two. Three."), chunk("Hello there.", [{ type: "list", at: "goodbye" }]), chunk("Hi.", [{ type: "shout", at: "Hi" }])],
    };
    expect(() => loadPassage(bad, catalogue)).toThrow(ContentError);
    try {
      loadPassage(bad, catalogue);
    } catch (e) {
      const text = (e as Error).message;
      expect(text).toContain("passage.catalogueVersion");
      expect(text).toContain("passage.chunks[0].text");
      expect(text).toContain("passage.chunks[1].annotations[0].at");
      expect(text).toContain("passage.chunks[2].annotations[0].type");
    }
  });
});
