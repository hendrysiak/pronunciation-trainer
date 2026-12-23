import { describe, expect, it } from "vitest";
import { checkResults, InvalidSubmission, MAX_CHECK_TEXT, parseCheckAnswers, readQuestions, textForCheck } from "../src/index";

const raw = (n: number) => ({ question: `Why ${n}?`, right: "right", wrong: ["w1", "w2", "w3"] });
const question = { question: "Why?", options: ["a", "b", "c", "d"], right: 1 };
const choice = (option: number) => ({ question, answer: { kind: "choice", option } });
const text = { question, answer: { kind: "text", text: "Because of b", spoken: true } };
const body = (answers: unknown[]) => ({ id: "check-0001", book: "gutenberg-1342", chapter: 2, answers });

describe("Comprehension Check", () => {
  it("mixes the options and remembers the right one", () => {
    let n = 0;
    const questions = readQuestions({ questions: [raw(1), raw(2), raw(3), raw(4)] }, () => -n++)!;
    expect(questions).toHaveLength(3);
    for (const q of questions) expect(q.options[q.right]).toBe("right");
    expect(questions[0]!.right).toBe(3);
  });

  it("needs three usable questions", () => {
    expect(readQuestions({ questions: [raw(1), raw(2)] }, Math.random)).toBeNull();
    expect(readQuestions({ questions: [raw(1), raw(2), { ...raw(3), wrong: ["right", "w2", "w3"] }] }, Math.random)).toBeNull();
    expect(readQuestions("no", Math.random)).toBeNull();
  });

  it("marks choices itself and own words by Claude's marks", () => {
    const check = parseCheckAnswers(body([choice(1), text, choice(0)]));
    expect(checkResults(check, { marks: [{ number: 2, correct: true, feedback: "Dobrze." }] })).toEqual([
      { correct: true, feedback: "" },
      { correct: true, feedback: "Dobrze." },
      { correct: false, feedback: "" },
    ]);
    expect(checkResults(check, { marks: [] })).toBeNull();
    expect(checkResults(parseCheckAnswers(body([choice(1), choice(1), choice(1)])), null)!.every((r) => r.correct)).toBe(true);
  });

  it("refuses an incomplete check", () => {
    expect(() => parseCheckAnswers(body([choice(1)]))).toThrow(InvalidSubmission);
    expect(() => parseCheckAnswers(body([choice(1), choice(4), choice(1)]))).toThrow(InvalidSubmission);
  });

  it("asks about the end of a text that is too long", () => {
    expect(textForCheck(["a", "b", "c"], 1, 2)).toBe("b\n\nc");
    const long = "x".repeat(MAX_CHECK_TEXT - 10);
    expect(textForCheck([long, "the end is here"], 0, 1)).toBe("the end is here");
    expect(textForCheck(["y".repeat(MAX_CHECK_TEXT + 5)], 0, 0)).toHaveLength(MAX_CHECK_TEXT);
  });
});
