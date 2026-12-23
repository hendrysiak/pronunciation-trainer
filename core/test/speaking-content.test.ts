import { describe, expect, it } from "vitest";
import { ContentError, loadRetellingTopics, loadSituations, loadGuessCards } from "../src/index";
import topicsJson from "../../content/retelling-topics.v1.json" with { type: "json" };
import situationsJson from "../../content/three-ways.v1.json" with { type: "json" };
import cardsJson from "../../content/guess-cards.v1.json" with { type: "json" };

function problemsOf(load: () => unknown): readonly string[] {
  try {
    load();
  } catch (error) {
    if (error instanceof ContentError) return error.problems;
    throw error;
  }
  return [];
}

describe("the shipped lists", () => {
  it("have at least 20 situations and 40 cards, from work and everyday life", () => {
    const { situations } = loadSituations(situationsJson);
    const { cards } = loadGuessCards(cardsJson);
    expect(situations.length).toBeGreaterThanOrEqual(20);
    expect(cards.length).toBeGreaterThanOrEqual(40);
    for (const list of [situations, cards]) {
      for (const area of ["work", "everyday"]) expect(list.filter((e) => e.area === area).length).toBeGreaterThanOrEqual(10);
    }
  });

  it("have topics for months of stories", () => {
    expect(loadRetellingTopics(topicsJson).topics.length).toBeGreaterThanOrEqual(20);
  });
});

describe("loading a broken list", () => {
  const card = { id: "deadline", area: "work", word: "deadline", banned: ["date", "finish", "time"], example: "The last possible day to hand something in." };
  const problems = (...cards: object[]) => problemsOf(() => loadGuessCards({ version: 1, cards }));

  it("names a card with too few banned words, a phrase instead of a word, and an id used twice", () => {
    expect(problems(card)).toEqual([]);
    expect(problems({ ...card, banned: ["date", "date", "time"] })).toEqual(["cards[0].banned: must have 3 different words"]);
    expect(problems({ ...card, word: "due date" })).toEqual(["cards[0].word: must be a single word"]);
    expect(problems(card, card)).toEqual(["cards[1].id: deadline is used twice"]);
  });

  it("refuses an example that says a banned word", () => {
    expect(problems({ ...card, example: "The day when you have to be finishing." })).toEqual(["cards[0].example: says finishing"]);
  });

  it("refuses a situation without one of the three people", () => {
    const { client: _, ...situation } = situationsJson.situations[0]!;
    expect(problemsOf(() => loadSituations({ version: 1, situations: [situation] }))).toEqual(["situations[0].client: must be a non-empty string"]);
  });
});
