import { describe, expect, it } from "vitest";
import {
  checkQuestions,
  deriveGrammar,
  emptyGrammar,
  filledSentence,
  grammarProfile,
  InvalidSubmission,
  isCorrect,
  loadGrammarCatalogue,
  loadGrammarCheck,
  parseGrammar,
  parseGrammarCheck,
  parseGrammarText,
  readGrammarAnalysis,
  scoreGrammarCheck,
  withGrammarDay,
  type CheckAnswer,
  type GrammarCounts,
  type GrammarRecord,
  type Turn,
} from "../src/index";
import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };
import checkJson from "../../content/grammar-check.v1.json" with { type: "json" };

const catalogue = loadGrammarCatalogue(grammarJson);
const check = loadGrammarCheck(checkJson, catalogue);
const question = (id: string) => check.items.flatMap((i) => i.questions).find((q) => q.id === id)!;

/** Takes the check, answering wrongly for these items. */
function take(wrong: string[]): CheckAnswer[] {
  const answers: CheckAnswer[] = [];
  for (;;) {
    const next = checkQuestions(check, catalogue, answers)[0];
    if (!next) return answers;
    answers.push({ question: next.id, answer: wrong.includes(next.code) ? "" : next.answer });
  }
}

describe("Grammar Check v1", () => {
  it("has 5 questions for every catalogue item", () => {
    expect(check.items.map((i) => i.code)).toEqual(catalogue.items.map((i) => i.code));
    expect(check.items.every((i) => i.questions.length === 5)).toBe(true);
  });

  it("does not put the right option in the same place all the time", () => {
    const places = check.items.flatMap((i) => i.questions).flatMap((q) => (q.options ? [q.options.indexOf(q.answer)] : []));
    const first = places.filter((p) => p === 0).length / places.length;
    expect(first).toBeGreaterThan(0.25);
    expect(first).toBeLessThan(0.6);
  });

  it("reports every problem in a broken file", () => {
    const broken = JSON.parse(JSON.stringify(checkJson)) as typeof checkJson;
    broken.items[0]!.questions[0]!.answer = "meeted";
    broken.items[0]!.questions[1]!.pattern = "nothing";
    broken.items[1]!.questions.pop();
    broken.items.pop();
    expect(() => loadGrammarCheck(broken, catalogue)).toThrow(/meeted[\s\S]*choice or gap pattern of GR1[\s\S]*must be 5 questions[\s\S]*every Grammar Catalogue item/);
  });
});

describe("taking the check", () => {
  it("asks 28 questions when all is right, and all 5 of an item that went wrong", () => {
    expect(take([])).toHaveLength(28);
    const answers = take(["GR1", "GR16"]);
    expect(answers).toHaveLength(28 + 3 + 4);
    expect(answers.filter((a) => a.question.startsWith("GR16-"))).toHaveLength(5);
  });

  it("looks closely at no more than the 5 most important items", () => {
    const answers = take(catalogue.items.map((i) => i.code));
    expect(answers).toHaveLength(28 + 5 * 3);
    expect(answers.filter((a) => a.question.startsWith("GR5-"))).toHaveLength(5);
    expect(answers.filter((a) => a.question.startsWith("GR6-"))).toHaveLength(2);
  });

  it("scores answers whatever their case, spaces and quotes", () => {
    const q = question("GR15-5");
    for (const right of ["don't have", " Don’t  have. ", "do not have"]) expect(isCorrect(q, right), right).toBe(true);
    for (const wrong of ["aren't having", "", "not have"]) expect(isCorrect(q, wrong), wrong).toBe(false);
  });

  it("counts opportunities and errors, with the sentence as answered and as it should be", () => {
    const counts = scoreGrammarCheck(check, [
      { question: "GR1-1", answer: "have met" },
      { question: "GR1-4", answer: "left" },
      { question: "GR7-1", answer: "about" },
      { question: "GR8-1", answer: "" },
    ]);
    expect(counts).toEqual({
      GR1: { errors: 1, opportunities: 2, examples: [{ sentence: "I have met Anna at the conference last week.", corrected: "I met Anna at the conference last week." }] },
      GR7: { errors: 1, opportunities: 1, examples: [{ sentence: "We discussed about the budget for an hour.", corrected: "We discussed the budget for an hour." }] },
      GR8: { errors: 1, opportunities: 1, examples: [{ sentence: "We've had this problem ___ three weeks.", corrected: "We've had this problem for three weeks." }] },
    });
    expect(filledSentence(question("GR15-5"), "don't have")).toBe("We don't have any tests for this module.");
  });

  it("refuses unknown, repeated and missing answers", () => {
    const answers = take(["GR3"]);
    expect(parseGrammarCheck({ id: "check-001", answers }, check, catalogue).answers).toEqual(answers);
    for (const bad of [answers.slice(1), [...answers, answers[0]], [...answers, { question: "GR99-1", answer: "a" }], "all"]) {
      expect(() => parseGrammarCheck({ id: "check-001", answers: bad }, check, catalogue)).toThrow(InvalidSubmission);
    }
    expect(() => parseGrammarCheck({ id: "x", answers }, check, catalogue)).toThrow(InvalidSubmission);
  });
});

describe("reading Claude's analysis", () => {
  const lines: Turn[] = [
    { speaker: "partner", text: "How long have you been on the team?" },
    { speaker: "learner", text: "I work here since March. Since March we have new manager, and he is OK." },
    { speaker: "learner", text: "I’ve bought a new laptop yesterday." },
  ];
  const read = (items: unknown) => readGrammarAnalysis({ items }, lines, catalogue);
  const present = { words: "I work here", sentence: "I work here since March.", corrected: "I've worked here since March." };

  it("turns errors and correct uses into errors and opportunities", () => {
    expect(
      read([
        { code: "GR2", errors: [present], correct: [] },
        { code: "GR8", errors: [], correct: ["since March", "Since March"] },
        { code: "GR1", errors: [{ words: "I've bought", sentence: "I've bought a new laptop yesterday", corrected: "I bought a new laptop yesterday" }], correct: [] },
      ]),
    ).toEqual({
      GR2: { errors: 1, opportunities: 1, examples: [{ sentence: present.sentence, corrected: present.corrected }] },
      GR8: { errors: 0, opportunities: 2, examples: [] },
      GR1: { errors: 1, opportunities: 1, examples: [{ sentence: "I've bought a new laptop yesterday", corrected: "I bought a new laptop yesterday" }] },
    });
  });

  it("drops what the learner did not say, corrections that change nothing and unknown codes", () => {
    expect(
      read([
        { code: "GR2", errors: [{ ...present, words: "I live here", sentence: "I live here since May." }, { ...present, corrected: "i work here, since march" }, { ...present, corrected: "" }], correct: [] },
        // The partner's words, half a word, nothing at all.
        { code: "GR4", errors: [], correct: ["How long have you been", "ork here", " … "] },
        { code: "GR99", errors: [present], correct: ["since March"] },
      ]),
    ).toEqual({});
  });

  it("counts words no more often than they were said, as errors first", () => {
    const wrong = { words: "since March", sentence: "I work here since March.", corrected: "I've worked here for a month." };
    expect(read([{ code: "GR8", errors: [], correct: ["since March", "since March"] }, { code: "GR8", errors: [wrong], correct: [] }])).toMatchObject({
      GR8: { errors: 1, opportunities: 2 },
    });
  });

  it("is null when the answer does not follow the schema", () => {
    for (const bad of [null, {}, { items: [{ code: "GR1" }] }, { items: [{ code: "GR1", errors: ["x"], correct: [] }] }, { items: [{ code: "GR1", errors: [], correct: [1] }] }]) {
      expect(readGrammarAnalysis(bad, lines, catalogue)).toBeNull();
    }
  });

  it("refuses a request without the learner's words", () => {
    const body = { id: "talk-0001", source: "conversation", lines };
    expect(parseGrammarText(body)).toEqual(body);
    for (const bad of [{ lines: [lines[0]] }, { lines: [] }, { source: "check" }, { id: "../state" }, { lines: [{ speaker: "learner", text: "x".repeat(4001) }] }, { audio: "x" }]) {
      expect(() => parseGrammarText({ ...body, ...bad })).toThrow(InvalidSubmission);
    }
  });
});

describe("the Grammar Profile", () => {
  const record = (id: string, createdAt: string, items: GrammarCounts, source: GrammarRecord["source"] = "conversation"): GrammarRecord => ({
    id, learnerId: "l", schemaVersion: 1, createdAt, source, catalogueVersion: 1, items,
  });
  const counts = (errors: number, opportunities: number, name = "s") => ({
    errors, opportunities, examples: Array.from({ length: errors }, (_, i) => ({ sentence: `${name}${i}`, corrected: `${name}${i}!` })),
  });
  const now = new Date("2027-01-28T12:00:00Z");

  it("adds up the last 4 weeks, ordered by priority × frequency, items with too little data last", () => {
    const grammar = deriveGrammar("l", [
      record("b", "2027-01-20T10:00:00Z", { GR1: counts(1, 6, "b"), GR9: counts(2, 2) }),
      record("a", "2027-01-01T10:00:00Z", { GR1: counts(3, 4, "a"), GR16: counts(5, 5) }, "check"),
      record("old", "2026-12-31T23:59:00Z", { GR1: counts(9, 9, "old"), GR2: counts(9, 9) }),
    ]);
    const profile = grammarProfile(catalogue, grammar, now);
    expect(profile).toMatchObject({ from: "2027-01-01", to: "2027-01-28", checkedAt: "2027-01-01T10:00:00Z" });
    expect(profile.entries).toHaveLength(17);
    const [first, second, third] = profile.entries;
    expect(first).toMatchObject({ code: "GR1", errors: 4, opportunities: 10, frequency: 0.4 });
    expect(first!.examples.map((e) => e.sentence)).toEqual(["a1", "a2", "b0"]);
    expect(second).toMatchObject({ code: "GR16", frequency: 1 });
    expect(first!.weight!).toBeGreaterThan(second!.weight!);
    // GR9 has 2 errors, but only 2 opportunities.
    expect(third).toMatchObject({ code: "GR2", opportunities: 0, frequency: null });
    expect(profile.entries.find((e) => e.code === "GR9")).toMatchObject({ errors: 2, frequency: null, weight: null });
  });

  it("keeps only the numbers of days that have left the window", () => {
    const grammar = deriveGrammar("l", [
      record("old", "2026-12-31T10:00:00Z", { GR1: counts(1, 2) }),
      record("first", "2027-01-01T10:00:00Z", { GR1: counts(1, 2) }),
      record("last", "2027-01-28T10:00:00Z", { GR1: counts(1, 2) }),
    ]);
    expect(Object.values(grammar.days).map((d) => [d.GR1!.errors, d.GR1!.examples.length])).toEqual([[1, 0], [1, 1], [1, 1]]);
  });

  it("counts a day again from all of its records and reads back what it stored", () => {
    const one = record("a", "2027-01-20T10:00:00Z", { GR1: counts(1, 2) });
    const once = withGrammarDay(emptyGrammar("l"), "2027-01-20", [one]);
    expect(withGrammarDay(once, "2027-01-20", [one])).toEqual(once);
    expect(parseGrammar(JSON.parse(JSON.stringify(once)))).toEqual(once);
    for (const bad of [null, {}, { ...once, schemaVersion: 2 }, { ...once, days: { today: {} } }, { ...once, days: { "2027-01-20": { GR1: { errors: 3, opportunities: 2, examples: [] } } } }]) {
      expect(parseGrammar(bad)).toBeNull();
    }
  });
});
