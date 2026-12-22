import { describe, expect, it } from "vitest";
import {
  carryFocusItems,
  conversationFocus,
  emptyRange,
  introduceFocusItem,
  InvalidSubmission,
  loadGrammarCatalogue,
  loadRangeCatalogue,
  parsePaceRequest,
  parseRange,
  rangeView,
  refreshRange,
  setRangePace,
  swapFocusItem,
  takeExtraItem,
  type LearnerRange,
  type RangeCatalogue,
} from "../src/index";
import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };
import rangeJson from "../../content/range-catalogue.v1.json" with { type: "json" };

const shipped = loadRangeCatalogue(rangeJson, loadGrammarCatalogue(grammarJson));
/** In catalogue order: S1 S2 P1 S3 P2 P3, where S1 and P2 share a form with Grammar Catalogue items. */
const catalogue: RangeCatalogue = {
  ...shipped,
  items: (
    [["S1", "structure", "GR14"], ["S2", "structure"], ["P1", "phrase"], ["S3", "structure"], ["P2", "phrase", "GR12"], ["P3", "phrase"]] as const
  ).map(([code, kind, grammarCode]) => {
    const { grammarCode: _, ...item } = shipped.items.find((i) => i.kind === kind)!;
    return { ...item, code, ...(grammarCode ? { grammarCode } : {}) };
  }),
};
const day = (n: number, hour = 9) => new Date(Date.UTC(2027, 0, n, hour));
const codes = (r: LearnerRange) => r.focus.map((f) => f.code);
const start = (pace = 2, at = day(1)) => refreshRange(setRangePace(emptyRange("learner-1"), pace), { catalogue, now: at });

describe("picking Focus Items", () => {
  it("starts at a pace of 2 with one structure and one phrase, the first of each in the catalogue", () => {
    const range = refreshRange(emptyRange("learner-1"), { catalogue, now: day(1) });
    expect(range.pace).toBe(2);
    expect(codes(range)).toEqual(["S1", "P1"]);
  });

  it("keeps phrases and structures in balance at every pace", () => {
    expect(codes(start(1))).toEqual(["S1"]);
    expect(codes(start(3))).toEqual(["S1", "P1", "S2"]);
    expect(codes(start(6))).toEqual(["S1", "P1", "S2", "P2", "S3", "P3"]);
  });

  it("alternates the kinds at a pace of 1", () => {
    const first = carryFocusItems(start(1), ["S1"], day(2));
    const second = refreshRange(first, { catalogue, now: day(8) });
    expect(codes(second)).toEqual(["P1"]);
    expect(codes(refreshRange(carryFocusItems(second, ["P1"], day(9)), { catalogue, now: day(15) }))).toEqual(["S2"]);
  });

  it("makes an item wait while a Grammar Target on the same form is active", () => {
    const blocked = refreshRange(emptyRange("learner-1"), { catalogue, now: day(1), activeGrammar: ["GR14"] });
    expect(codes(blocked)).toEqual(["S2", "P1"]);
    // The Target has left the active set: the item is the next structure.
    expect(codes(refreshRange(setRangePace(blocked, 3), { catalogue, now: day(2) }))).toEqual(["S2", "P1", "S1"]);
  });

  it("fills up with the other kind when one runs out, and stops when nothing is left", () => {
    const phrases = { ...catalogue, items: catalogue.items.filter((i) => i.kind === "phrase") };
    expect(codes(refreshRange(setRangePace(emptyRange("x"), 6), { catalogue: phrases, now: day(1) }))).toEqual(["P1", "P2", "P3"]);
  });

  it("drops an item the catalogue no longer has", () => {
    const without = { ...catalogue, items: catalogue.items.filter((i) => i.code !== "S1") };
    expect(codes(refreshRange(start(), { catalogue: without, now: day(2) }))).toEqual(["P1", "S2"]);
  });
});

describe("weekly rotation", () => {
  it("replaces an item after a week in which a conversation carried it, by catalogue priority", () => {
    const range = carryFocusItems(start(), ["S1", "P1"], day(3));
    expect(codes(refreshRange(range, { catalogue, now: day(7, 23) }))).toEqual(["S1", "P1"]);
    const next = refreshRange(range, { catalogue, now: day(8, 0) });
    expect(codes(next)).toEqual(["S2", "P2"]);
    expect(next.focus.map((f) => f.since)).toEqual([day(8, 0).toISOString(), day(8, 0).toISOString()]);
  });

  it("keeps an item no conversation has carried yet", () => {
    expect(codes(refreshRange(carryFocusItems(start(), ["P1"], day(3)), { catalogue, now: day(20) }))).toEqual(["S1", "P2"]);
  });

  it("brings items back, in the order they left, once every other one has had its turn", () => {
    let range = start();
    const seen: string[][] = [];
    for (let week = 0; week < 4; week++) {
      seen.push(codes(range));
      range = refreshRange(carryFocusItems(range, codes(range), day(2 + week * 7)), { catalogue, now: day(8 + week * 7) });
    }
    expect(seen).toEqual([["S1", "P1"], ["S2", "P2"], ["S3", "P3"], ["S1", "P1"]]);
  });
});

describe("the Range Pace", () => {
  it("fills new places at once when it goes up", () => {
    expect(codes(refreshRange(setRangePace(start(), 4), { catalogue, now: day(2) }))).toEqual(["S1", "P1", "S2", "P2"]);
  });

  it("when it goes down keeps the items already carried or introduced; the others are next in the queue again", () => {
    const four = carryFocusItems(introduceFocusItem(start(4), "P2", day(1)), ["S2"], day(1));
    const two = refreshRange(setRangePace(four, 2), { catalogue, now: day(2) });
    expect(codes(two)).toEqual(["S2", "P2"]);
    expect(codes(refreshRange(setRangePace(two, 4), { catalogue, now: day(2) }))).toEqual(["S2", "P2", "S1", "P1"]);
  });

  it("gives one extra item now, only one at a time, and does not refill its place", () => {
    const at = { catalogue, now: day(2) };
    const extra = takeExtraItem(start(), at);
    expect(codes(extra)).toEqual(["S1", "P1", "S2"]);
    expect(extra.pace).toBe(2);
    expect(takeExtraItem(extra, at)).toEqual(extra);
    const later = refreshRange(carryFocusItems(extra, ["S1"], day(3)), { catalogue, now: day(8) });
    expect(codes(later)).toEqual(["P1", "S2"]);
    expect(rangeView(later, catalogue).canTakeExtra).toBe(true);
  });

  it("is read as a whole number from 1 to 6, or a request for one extra item", () => {
    expect(parsePaceRequest({ pace: 6 })).toEqual({ pace: 6 });
    expect(parsePaceRequest({ extra: true })).toEqual({ extra: true });
    for (const bad of [{ pace: 0 }, { pace: 7 }, { pace: 2.5 }, { pace: "3" }, { extra: false }, { pace: 2, extra: true }, {}, null]) {
      expect(() => parsePaceRequest(bad)).toThrow(InvalidSubmission);
    }
  });
});

describe("swapping an item", () => {
  it("puts the next one in its place and sends it to the end of the queue", () => {
    const at = { catalogue, now: day(2) };
    let range = swapFocusItem(start(), "S1", at);
    expect(codes(range)).toEqual(["S2", "P1"]);
    range = swapFocusItem(range, "S2", at);
    expect(codes(range)).toEqual(["S3", "P1"]);
    // Every structure has been offered: the one swapped first comes back first.
    expect(codes(swapFocusItem(range, "S3", at))).toEqual(["S1", "P1"]);
  });

  it("keeps an extra item's place, and changes nothing for an item that is not in focus", () => {
    const at = { catalogue, now: day(2) };
    const extra = takeExtraItem(start(), at);
    expect(codes(swapFocusItem(extra, "P1", at))).toEqual(["S1", "P2", "S2"]);
    expect(swapFocusItem(extra, "S3", at)).toEqual(extra);
  });

  it("keeps the item when there is nothing to swap it for", () => {
    const one = { ...catalogue, items: catalogue.items.slice(0, 1) };
    const range = refreshRange(emptyRange("x"), { catalogue: one, now: day(1) });
    expect(codes(swapFocusItem(range, "S1", { catalogue: one, now: day(1) }))).toEqual(["S1"]);
  });
});

describe("Focus Items in a conversation", () => {
  it("are at most 3, those carried least recently first", () => {
    let range = start(5);
    expect(codes(range)).toEqual(["S1", "P1", "S2", "P2", "S3"]);
    expect(conversationFocus(range)).toEqual(["S1", "P1", "S2"]);
    range = carryFocusItems(range, ["S1", "P1", "S2"], day(1, 10));
    expect(conversationFocus(range)).toEqual(["P2", "S3", "S1"]);
    range = carryFocusItems(range, ["P2", "S3", "S1"], day(1, 11));
    expect(conversationFocus(range)).toEqual(["P1", "S2", "S1"]);
  });
});

describe("what the app shows", () => {
  it("is the items with their content, which are new, and which the next conversation carries", () => {
    const range = introduceFocusItem(start(), "S1", day(1));
    const view = rangeView(range, catalogue);
    expect(view.focus.map((f) => [f.item.code, f.isNew])).toEqual([["S1", false], ["P1", true]]);
    expect(view.focus[0]!.item.explanation).toBe(catalogue.items[0]!.explanation);
    expect(view).toMatchObject({ pace: 2, conversation: ["S1", "P1"], canTakeExtra: true });
  });
});

describe("the stored document", () => {
  it("is read back, and refused when it is not one", () => {
    const range = carryFocusItems(start(), ["S1"], day(1));
    expect(parseRange(JSON.parse(JSON.stringify(range)))).toEqual(range);
    for (const bad of [null, {}, { ...range, schemaVersion: 99 }, { ...range, pace: 9 }, { ...range, focus: [{ code: "S1" }] }, { ...range, deferred: [1] }]) {
      expect(parseRange(bad)).toBeNull();
    }
  });
});
