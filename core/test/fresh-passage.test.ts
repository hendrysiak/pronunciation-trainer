import { describe, expect, it } from "vitest";
import {
  applyDiagnosisUpdate,
  fingerprint,
  FRESH_MIN_OPPORTUNITIES,
  freshPassageProblems,
  loadCatalogue,
  loadLexicon,
  loadPassage,
  loadTopics,
  loadWordList,
  newDiagnosis,
  newFreshPassage,
  nextStep,
  noTargets,
  parseDiagnosisUpdate,
  parseFreshPassage,
  planDiagnosis,
  readDraft,
  trustedLexicon,
  type FreshPassageDraft,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import passageJson from "../../content/diagnostic-passage.v1.json" with { type: "json" };
import topicsJson from "../../content/free-speech-topics.v1.json" with { type: "json" };
import wordListJson from "../../content/word-list.v1.json" with { type: "json" };
import lexiconJson from "../../content/lexicon/lexicon.v1.json" with { type: "json" };

const catalogue = loadCatalogue(catalogueJson);
const lexicon = loadLexicon(lexiconJson);
const passage = loadPassage(passageJson, catalogue);
const NOW = new Date("2026-12-22T09:00:00Z");

/** 67 words that cover every item: the first five chunks of the Diagnostic Passage. */
const good: FreshPassageDraft = { title: "A long Thursday", chunks: passage.chunks.slice(0, 5) };

describe("freshPassageProblems", () => {
  it("accepts 60–80 words in short chunks that cover every catalogue item", () => {
    expect(freshPassageProblems(good, catalogue, lexicon, new Set())).toEqual([]);
  });

  it("refuses a text of the wrong length", () => {
    const short = { ...good, chunks: good.chunks.slice(0, 2) };
    expect(freshPassageProblems(short, catalogue, lexicon, new Set()).join("\n")).toMatch(/words; it needs 60 to 80/);
  });

  it("refuses a text that leaves catalogue items without enough opportunities", () => {
    const flat = { title: "Flat", chunks: Array.from({ length: 7 }, () => ({ text: "My cat is a cat, and I see it all day.", annotations: [] })) };
    const problems = freshPassageProblems(flat, catalogue, lexicon, new Set());
    expect(problems.some((p) => p.startsWith("G11 ") && p.includes(`at least ${FRESH_MIN_OPPORTUNITIES}`))).toBe(true);
  });

  it("refuses a text used before, whatever its punctuation or capitals", () => {
    const used = new Set([fingerprint(good.chunks.map((c) => c.text.toUpperCase().replace(/,/g, "")).join(" "))]);
    expect(freshPassageProblems(good, catalogue, lexicon, used)).toEqual(["This text was used before."]);
  });

  it("refuses chunks of three sentences and annotations that are not in their chunk", () => {
    const bad = {
      ...good,
      chunks: [
        { text: "One. Two. Three.", annotations: [] },
        { ...good.chunks[1]!, annotations: [{ type: "yes-no-question" as const, at: "is it ready" }] },
        ...good.chunks.slice(2),
      ],
    };
    const problems = freshPassageProblems(bad, catalogue, lexicon, new Set()).join("\n");
    expect(problems).toMatch(/Chunk 1 has 3 sentences/);
    expect(problems).toMatch(/Chunk 2: the yes-no-question annotation "is it ready" is not in its text/);
  });

  it("gives the same answer with the trusted lexicon the Worker uses", () => {
    const trusted = trustedLexicon(lexiconJson as never);
    expect(freshPassageProblems(good, catalogue, trusted, new Set())).toEqual([]);
    expect(trusted.entries.get("think")).toEqual(lexicon.entries.get("think"));
    expect(trusted.entries.has("constructor")).toBe(lexicon.entries.has("constructor"));
  });
});

describe("readDraft and the stored passage", () => {
  it("reads Haiku's answer and refuses unknown annotation types", () => {
    expect(readDraft(JSON.parse(JSON.stringify(good)))).toEqual(good);
    expect(readDraft({ title: "x", chunks: [{ text: "Hi.", annotations: [{ type: "shout", at: "Hi" }] }] })).toBeNull();
    expect(readDraft("not json")).toBeNull();
  });

  it("stores the prompt version, the model and the coverage, and reads them back", () => {
    const fresh = newFreshPassage(good, { id: "f1", learnerId: "learner-1", now: NOW, promptVersion: 1, model: "claude-haiku-5-5" }, catalogue, lexicon);
    expect(fresh).toMatchObject({ id: "f1", promptVersion: 1, model: "claude-haiku-5-5", catalogueVersion: catalogue.version });
    expect(fresh.coverage.G11).toBeGreaterThanOrEqual(FRESH_MIN_OPPORTUNITIES);
    expect(parseFreshPassage(JSON.parse(JSON.stringify(fresh)))).toEqual(fresh);
  });
});

describe("a diagnosis with a Fresh Passage", () => {
  const fresh = newFreshPassage(good, { id: "f1", learnerId: "learner-1", now: NOW, promptVersion: 1, model: "m" }, catalogue, lexicon);
  const plan = planDiagnosis({
    passage,
    fresh,
    wordList: loadWordList(wordListJson, catalogue),
    topics: loadTopics(topicsJson),
    targets: noTargets(),
    completed: 0,
    keepRecording: null,
  });

  it("reads the Fresh Passage after the Diagnostic Passage, and keeps its chunks apart", () => {
    let record = newDiagnosis(plan, { id: "d1", learnerId: "learner-1", catalogueVersion: 1, now: NOW });
    expect(plan.fresh).toEqual({ id: "f1", chunkCount: 5 });
    for (let index = 0; index < plan.chunkCount; index++) {
      record = applyDiagnosisUpdate(record, { kind: "part", part: { kind: "chunk", index }, attempts: [] }, NOW);
    }
    expect(nextStep(record)).toEqual({ kind: "fresh", index: 0 });
    record = applyDiagnosisUpdate(record, { kind: "part", part: { kind: "fresh", index: 0 }, attempts: [] }, NOW);
    expect(record.done.freshChunks).toEqual([0]);
    expect(record.done.chunks).toHaveLength(plan.chunkCount);
  });

  it("takes a fresh chunk's Attempt with the Fresh Passage's text and annotations", () => {
    const record = newDiagnosis(plan, { id: "d1", learnerId: "learner-1", catalogueVersion: 1, now: NOW });
    const index = fresh.chunks.findIndex((c) => c.annotations.length > 0);
    const attempt = { schemaVersion: 1, referenceText: fresh.chunks[index]!.text, recognizedText: "", scores: { pronunciation: 80, accuracy: 80, fluency: 80, completeness: null, prosody: null }, words: [] };
    const update = parseDiagnosisUpdate(
      { part: { kind: "fresh", index }, attempts: [{ activity: "diagnosis", audioSeconds: 4, attempt }] },
      record,
      { passage, fresh },
    );
    expect(update).toMatchObject({ attempts: [{ annotations: fresh.chunks[index]!.annotations.map((a) => a.type) }] });
  });
});
