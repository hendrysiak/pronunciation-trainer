import { describe, expect, it } from "vitest";
import { contextOf, practiceParagraph, readingParts, sentenceAt, sentenceSpans, shadowSentences, spokenText, textAround, wordAtOffset, wordsOf } from "../src/index";

const p = "“My dear Mr. Bennet,” said his lady to him one day, “have you heard that Netherfield Park is let at last?” Mr. Bennet replied that he hadn’t. J. Smith laughed! “Go on.” It was a drawing-room joke…";

describe("wordAtOffset", () => {
  it("finds the whole word, with apostrophes and hyphens, and nothing between words", () => {
    expect(wordAtOffset(p, p.indexOf("adn’t"))).toMatchObject({ text: "hadn’t" });
    expect(wordAtOffset(p, p.indexOf("room"))!.text).toBe("drawing-room");
    const word = wordAtOffset(p, 4)!;
    expect(p.slice(word.start, word.end)).toBe("dear");
    expect(wordAtOffset("one  — two", 5)).toBeNull();
    expect(wordAtOffset("one", 99)).toBeNull();
  });
});

describe("sentenceSpans", () => {
  it("does not stop at titles and initials, and keeps closing quotes", () => {
    const spans = sentenceSpans(p);
    expect(spans.map((s) => s.text.slice(0, 12))).toEqual(["“My dear Mr.", "Mr. Bennet r", "J. Smith lau", "“Go on.”", "It was a dra"]);
    for (const s of spans) expect(p.slice(s.start, s.end)).toBe(s.text);
  });

  it("ends a sentence at the word I", () => {
    expect(sentenceSpans("So did I. He left.")).toHaveLength(2);
  });
});

describe("contextOf", () => {
  it("is the sentence, or the part of a very long one around the word", () => {
    const at = p.indexOf("replied");
    expect(contextOf(p, { start: at, end: at + 7 })).toBe("Mr. Bennet replied that he hadn’t.");
    const long = `${"and so on ".repeat(60)}needle ${"and more ".repeat(60)}end.`;
    const start = long.indexOf("needle");
    const context = contextOf(long, { start, end: start + 6 });
    expect(context.length).toBeLessThanOrEqual(400);
    expect(context).toMatch(/^… .*\bneedle\b.* …$/);
  });
});

describe("readingParts", () => {
  it("keeps every word, in parts short enough for one recording", () => {
    const long = `${"He walked, and he talked, and he sang; ".repeat(12)}then he stopped. Short one. Another short one.`;
    const parts = readingParts(long);
    expect(parts.every((x) => x.length <= 220)).toBe(true);
    expect(wordsOf(parts.join(" "))).toEqual(wordsOf(long));
    expect(parts.at(-1)).toContain("Short one. Another short one.");
  });

  it("gives Azure plain text", () => {
    expect(spokenText("“Don’t go—please,” she _said_.")).toBe("Don't go, please, she said.");
  });
});

describe("practiceParagraph", () => {
  const words = (n: number) => `Word ${"word ".repeat(n - 2)}end.`;
  it("takes the next fitting paragraph, going round to the start", () => {
    expect(practiceParagraph([words(40), "Short.", words(300), words(50)], 1, "aloud")).toBe(3);
    expect(practiceParagraph([words(40), "Short."], 1, "aloud")).toBe(0);
    expect(practiceParagraph(["Short."], 0, "aloud")).toBeNull();
    expect(practiceParagraph(["Short.", "He came in quite late. She did not look up."], 0, "shadow")).toBe(1);
    expect(shadowSentences(`Yes. He came in quite late. ${words(60)}`).map((s) => s.text)).toEqual(["He came in quite late."]);
  });
});

describe("textAround", () => {
  it("gives a sentence the text before and after it, from the paragraphs next to it too", () => {
    const book = ["Jane had tried for years.", "“I am tired.” She gave it up. Nobody spoke.", "It rained."];
    const sentence = sentenceAt(book[1]!, book[1]!.indexOf("gave"))!;
    expect(sentence.text).toBe("She gave it up.");
    expect(textAround(book, 1, sentence)).toBe(book.join(" "));
    expect(textAround(book, 1, sentence, 10, 9)).toBe("tired.” She gave it up. Nobody");
  });
});
