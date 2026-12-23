import { describe, expect, it } from "vitest";
import { bannedWords, isGuessed, maskedExplanation, parseExplanation, readGuess, type GuessCard, type GuessCards } from "../src/index";

const card: GuessCard = { id: "taxi", area: "everyday", word: "taxi", banned: ["drive", "carry", "stop"], forms: ["drove", "driver"], accept: ["cab"], example: "A car with a meter." };

describe("bannedWords", () => {
  it("finds the word itself and the banned ones, whatever the case and punctuation", () => {
    expect(bannedWords("A Taxi. You don't have to drive, it will stop!", card)).toEqual(["taxi", "drive", "stop"]);
  });

  it.each([
    ["drives", "drive"],
    ["driving", "drive"],
    ["carried", "carry"],
    ["carries", "carry"],
    ["stopped", "stop"],
    ["stopping", "stop"],
    ["taxis", "taxi"],
    ["taxi's", "taxi"],
  ])("finds %s as a form of %s", (form) => {
    expect(bannedWords(`and then it ${form} here`, card)).toEqual([form]);
  });

  it("finds the irregular forms and relatives listed on the card", () => {
    expect(bannedWords("The driver drove us home", card)).toEqual(["driver", "drove"]);
  });

  it("finds a compound heard as two words or with a hyphen", () => {
    const deadline = { word: "deadline", banned: ["date", "finish", "time"] };
    expect(bannedWords("It is a dead line for work", deadline)).toEqual(["dead line"]);
    expect(bannedWords("It is the dead-line", deadline)).toEqual(["dead-line"]);
  });

  it("leaves alone words that only contain a banned one", () => {
    expect(bannedWords("An unstoppable carriage with a stopwatch", card)).toEqual([]);
  });

  it("names each word once", () => {
    expect(bannedWords("Stop, stop, stop", card)).toEqual(["stop"]);
  });
});

describe("maskedExplanation", () => {
  it("hides what was not allowed and keeps the rest as it was said", () => {
    expect(maskedExplanation("You call a taxi, and the driver takes you home.", card)).toBe("You call a […], and the […] takes you home.");
    expect(maskedExplanation("A yellow car in New York.", card)).toBe("A yellow car in New York.");
  });
});

describe("isGuessed", () => {
  it("takes the word in any form, another name for it, and an article before it", () => {
    for (const guess of ["taxi", "Taxis", "a taxi", "the cab.", "cabs"]) expect(isGuessed(guess, card), guess).toBe(true);
    for (const guess of ["bus", "taxi driver", "tax"]) expect(isGuessed(guess, card), guess).toBe(false);
  });

  it("does not mind the number or a space", () => {
    expect(isGuessed("headphone", { word: "headphones" })).toBe(true);
    expect(isGuessed("head phones", { word: "headphones" })).toBe(true);
  });
});

describe("parseExplanation", () => {
  const cards: GuessCards = { version: 1, cards: [card] };
  it("reads the card and the transcript", () => {
    expect(parseExplanation({ card: "taxi", transcript: " A yellow car. " }, cards)).toEqual({ card, transcript: "A yellow car." });
  });
  it.each([
    [{ card: "bus", transcript: "x" }],
    [{ card: "taxi", transcript: " " }],
    [{ card: "taxi", transcript: "x".repeat(1501) }],
    [{ card: "taxi", transcript: "x", audio: "…" }],
  ])("refuses %#", (body) => {
    expect(() => parseExplanation(body, cards)).toThrow();
  });
});

it("readGuess takes only a short text", () => {
  expect(readGuess({ guess: " taxi " })).toBe("taxi");
  for (const bad of [null, {}, { guess: "" }, { guess: 3 }, { guess: "x".repeat(61) }]) expect(readGuess(bad)).toBeNull();
});
