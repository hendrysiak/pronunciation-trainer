import { describe, expect, it } from "vitest";
import {
  carryFocusItems,
  conversationFocus,
  deriveRangeProfile,
  emptyRange,
  introduceFocusItem,
  InvalidSubmission,
  loadGrammarCatalogue,
  loadRangeCatalogue,
  parsePaceRequest,
  parseRange,
  rangeView,
  recordRangeUse,
  refreshRange,
  setRangePace,
  swapFocusItem,
  takeExtraItem,
  type LearnerRange,
  type RangeCatalogue,
  type RangeRecord,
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
/** Refreshed, as the Worker does with every change. */
const refresh = (r: LearnerRange, now: Date, activeGrammar: string[] = []) => refreshRange(r, { catalogue, now, activeGrammar });

let records = 0;
type Marks = { chances?: number; uses?: number; tries?: number };
/** An analysed conversation held at `at`: what it carried, and per item the correct uses, other chances and wrong tries. */
function talk(at: Date, carried: string[], items: Record<string, Marks> = {}): RangeRecord {
  return {
    id: `talk-${++records}`,
    learnerId: "learner-1",
    schemaVersion: 1,
    createdAt: at.toISOString(),
    catalogueVersion: 1,
    promptVersion: 1,
    model: "m",
    carried,
    practised: carried,
    items: Object.fromEntries(
      Object.entries(items).map(([code, { chances = 0, uses = 0, tries = 0 }]) => [
        code,
        { chances: chances + uses, uses: Array(uses).fill("Said well."), tries: Array(tries).fill({ sentence: "Said bad.", corrected: "Said well." }) },
      ]),
    ),
    suggestions: [],
    phrases: [],
  };
}
/** The range after a conversation was analysed, on the day it was held. */
const after = (r: LearnerRange, n: number, carried: string[], items?: Record<string, Marks>) => refresh(recordRangeUse(refresh(r, day(n)), talk(day(n), carried, items)), day(n, 10));
const start = (pace = 2, at = day(1)) => refreshRange(setRangePace(emptyRange("learner-1"), pace, day(1)), { catalogue, now: at });

describe("a Second Take", () => {
  it("on the same day is not another day towards acquiring an item; the next day it is", () => {
    let range = after(start(), 1, ["S1"], { S1: { uses: 1 } });
    range = after(range, 1, ["S1"], { S1: { uses: 1 } });
    expect(range.focus.find((f) => f.code === "S1")).toMatchObject({ usedOn: ["2027-01-01"], carriedOn: ["2027-01-01"] });
    expect(range.acquired).toEqual([]);
    expect(after(range, 2, ["S1"], { S1: { uses: 1 } }).acquired.map((a) => a.code)).toEqual(["S1"]);
  });
});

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
    const seen = ["S1", "P1", "S2"];
    let range = start(1);
    for (const code of seen) {
      expect(codes(range)).toEqual([code]);
      range = swapFocusItem(range, code, { catalogue, now: day(1) });
    }
    expect(codes(range)).toEqual(["P2"]);
  });

  it("picks avoided items first: at least 3 chances and no correct use", () => {
    const range = after(start(1), 2, ["S1"], { S3: { chances: 3 }, S2: { chances: 2 } });
    expect(codes(refresh(setRangePace(range, 5, day(1)), day(2)))).toEqual(["S1", "P1", "S3", "P2", "S2"]);
    const used = after(range, 3, ["S1"], { S3: { uses: 1 } });
    expect(codes(refresh(setRangePace(used, 5, day(1)), day(3)))).toEqual(["S1", "P1", "S2", "P2", "S3"]);
  });

  it("does not count tries with a wrong form as chances", () => {
    const range = after(start(1), 2, ["S1"], { S3: { tries: 3 } });
    expect(codes(refresh(setRangePace(range, 3, day(1)), day(2)))).toEqual(["S1", "P1", "S2"]);
  });

  it("makes an item wait while a Grammar Target on the same form is active", () => {
    const blocked = refreshRange(emptyRange("learner-1"), { catalogue, now: day(1), activeGrammar: ["GR14"] });
    expect(codes(blocked)).toEqual(["S2", "P1"]);
    // The Target has left the active set: the item is the next structure.
    expect(codes(refreshRange(setRangePace(blocked, 3, day(1)), { catalogue, now: day(2) }))).toEqual(["S2", "P1", "S1"]);
  });

  it("fills up with the other kind when one runs out, and stops when nothing is left", () => {
    const phrases = { ...catalogue, items: catalogue.items.filter((i) => i.kind === "phrase") };
    expect(codes(refreshRange(setRangePace(emptyRange("x"), 6, day(1)), { catalogue: phrases, now: day(1) }))).toEqual(["P1", "P2", "P3"]);
  });

  it("drops an item the catalogue no longer has", () => {
    const without = { ...catalogue, items: catalogue.items.filter((i) => i.code !== "S1") };
    expect(codes(refreshRange(start(), { catalogue: without, now: day(2) }))).toEqual(["P1", "S2"]);
  });
});

describe("the life of an item", () => {
  it("is acquired after a correct use on 2 different days, and replaced at once", () => {
    let range = after(start(), 2, ["S1", "P1"], { S1: { uses: 1 } });
    // Again on the same day: one good day is not two.
    range = after(range, 2, ["S1", "P1"], { S1: { uses: 2 } });
    expect(codes(range)).toEqual(["S1", "P1"]);
    range = after(range, 3, ["S1", "P1"], { S1: { uses: 1 } });
    expect(codes(range)).toEqual(["P1", "S2"]);
    expect(range.acquired).toEqual([{ code: "S1", since: "2027-01-03" }]);
    // It is not picked again while it is acquired.
    expect(codes(refresh(setRangePace(range, 6, day(1)), day(3)))).not.toContain("S1");
  });

  it("counts a use also when the conversation carried other items", () => {
    const range = after(after(start(), 2, ["S1"], { P1: { uses: 1 } }), 3, ["S1"], { P1: { uses: 1 } });
    expect(range.acquired.map((a) => a.code)).toEqual(["P1"]);
  });

  it("does not acquire an item by chances or wrong tries", () => {
    const range = after(after(start(), 2, ["S1"], { S1: { tries: 2 } }), 3, ["S1"], { S1: { chances: 1 } });
    expect(codes(range)).toEqual(["S1", "P1"]);
    expect(range.acquired).toEqual([]);
  });

  it("goes back to the queue after conversations on 4 different days that carried it, even if it is avoided", () => {
    let range = start();
    for (const n of [2, 2, 3, 4]) range = after(range, n, ["S1"], { S1: { chances: 1 } });
    expect(codes(range)).toEqual(["S1", "P1"]);
    range = after(range, 5, ["S1"], { S1: { uses: 1 } });
    expect(codes(range)).toEqual(["P1", "S2"]);
    expect(range.deferred).toEqual(["S1"]);
    range = after(range, 6, ["P1"], { S3: { uses: 1 } });
    // Its earlier days are forgotten: it starts again when its turn comes.
    expect(codes(refresh(setRangePace(range, 6, day(1)), day(6)))).toEqual(["P1", "S2", "P2", "S3", "P3", "S1"]);
  });

  it("stays while no conversation carries it", () => {
    let range = start();
    for (const n of [2, 3, 4, 5]) range = after(range, n, ["P1"]);
    expect(codes(range)).toEqual(["S1", "P2"]);
    expect(codes(refresh(range, day(60)))).toEqual(["S1", "P2"]);
  });

  it("comes back from acquired after 8 weeks with chances but no use", () => {
    const acquired = after(after(start(), 2, ["S1"], { S1: { uses: 1 } }), 3, ["S1"], { S1: { uses: 1 } });
    const isAcquired = (r: LearnerRange, n: number) => refresh(r, day(n)).acquired.some((a) => a.code === "S1");
    expect(isAcquired(acquired, 200)).toBe(true);
    const missed = after(acquired, 20, [], { S1: { chances: 1 } });
    expect(isAcquired(missed, 3 + 55)).toBe(true);
    expect(isAcquired(missed, 3 + 56)).toBe(false);
    const usedSince = after(missed, 30, [], { S1: { uses: 1 } });
    expect(isAcquired(usedSince, 3 + 56)).toBe(true);
    expect(codes(refresh(setRangePace(refresh(missed, day(59)), 6, day(1)), day(59)))).toContain("S1");
  });

  it("counts a conversation once, however often it is sent", () => {
    const record = talk(day(2), ["S1"], { S1: { uses: 1 } });
    const once = recordRangeUse(start(), record);
    expect(recordRangeUse(once, record)).toBe(once);
  });

  it("ignores for a new item a conversation held before it was picked and sent late", () => {
    const range = recordRangeUse(start(2, day(5)), talk(day(2), ["S2"], { S1: { uses: 1 } }));
    expect(range.focus[0]!.usedOn).toEqual([]);
    expect(range.profile.items.S1!.uses).toBe(1);
  });
});

describe("the Range Pace", () => {
  it("fills new places at once when it goes up", () => {
    expect(codes(refreshRange(setRangePace(start(), 4, day(1)), { catalogue, now: day(2) }))).toEqual(["S1", "P1", "S2", "P2"]);
  });

  it("when it goes down keeps the items already carried or introduced; the others are next in the queue again", () => {
    const four = carryFocusItems(introduceFocusItem(start(4), "P2", day(1)), ["S2"], day(1));
    const two = refreshRange(setRangePace(four, 2, day(1)), { catalogue, now: day(2) });
    expect(codes(two)).toEqual(["S2", "P2"]);
    expect(codes(refreshRange(setRangePace(two, 4, day(1)), { catalogue, now: day(2) }))).toEqual(["S2", "P2", "S1", "P1"]);
  });

  it("gives one extra item now, only one at a time, and does not refill its place", () => {
    const at = { catalogue, now: day(2) };
    const extra = takeExtraItem(start(), at);
    expect(codes(extra)).toEqual(["S1", "P1", "S2"]);
    expect(extra.pace).toBe(2);
    expect(takeExtraItem(extra, at)).toEqual(extra);
    const later = after(after(extra, 2, ["S1"], { S1: { uses: 1 } }), 3, ["S1"], { S1: { uses: 1 } });
    expect(codes(later)).toEqual(["P1", "S2"]);
    expect(rangeView(later, catalogue, day(1)).canTakeExtra).toBe(true);
  });

  it("is read as a whole number from 1 to 6, or a request for one extra item", () => {
    expect(parsePaceRequest({ pace: 6 })).toEqual({ pace: 6 });
    expect(parsePaceRequest({ extra: true })).toEqual({ extra: true });
    for (const bad of [{ pace: 0 }, { pace: 7 }, { pace: 2.5 }, { pace: "3" }, { extra: false }, { pace: 2, extra: true }, {}, null]) {
      expect(() => parsePaceRequest(bad)).toThrow(InvalidSubmission);
    }
  });
});

describe("the weekly look at the Range Pace", () => {
  const review = (range: LearnerRange, n = 8) => refresh(range, day(n)).pace;

  it("goes up by 1 when at least half of the week's items were acquired", () => {
    const one = after(after(start(), 2, ["S1"], { S1: { uses: 1 } }), 3, ["S1"], { S1: { uses: 1 } });
    expect(review(one, 7)).toBe(2);
    const next = refresh(one, day(8));
    expect(next.pace).toBe(3);
    expect(next.focus).toHaveLength(3);
    // Of 4 items one is not half.
    const four = after(after(start(4), 2, ["S1"], { S1: { uses: 1 } }), 3, ["S1"], { S1: { uses: 1 } });
    expect(review(four)).toBe(4);
  });

  it("goes down by 1 when none was used despite chances", () => {
    const missed = after(after(start(), 2, ["S1"], { S1: { chances: 1 } }), 3, ["P1"]);
    const next = refresh(missed, day(8));
    expect(next.pace).toBe(1);
    expect(next.focus).toHaveLength(1);
  });

  it("stays when an item was used, when there were no chances, and after wrong tries only", () => {
    const week = (items: Record<string, Marks>) => after(after(start(), 2, ["S1"], items), 3, ["P1"]);
    expect(review(week({ S1: { chances: 2 }, P1: { uses: 1 } }))).toBe(2);
    expect(review(week({}))).toBe(2);
    expect(review(week({ S1: { tries: 2 } }))).toBe(2);
    // Chances for items that are only watched are no reason to slow down.
    expect(review(week({ S3: { chances: 5 } }))).toBe(2);
  });

  it("does not change with conversations on fewer than 2 days", () => {
    const missed = after(after(start(), 2, ["S1"], { S1: { chances: 1 } }), 2, ["S1"], { S1: { chances: 1 } });
    expect(review(missed)).toBe(2);
    // The next week starts empty: one more day then is again only one.
    expect(refresh(after(refresh(missed, day(8)), 9, ["S1"], { S1: { chances: 1 } }), day(15)).pace).toBe(2);
  });

  it("stays between 1 and 6", () => {
    const missed = (pace: number) => after(after(start(pace), 2, ["S1"], { S1: { chances: 1 } }), 3, ["S1"]);
    expect(review(missed(1))).toBe(1);
    const all = { S1: { uses: 1 }, P1: { uses: 1 }, S2: { uses: 1 } };
    expect(review(after(after(start(6), 2, ["S1"], all), 3, ["S1"], all))).toBe(6);
  });

  it("goes on from a pace the Learner set, with a new week", () => {
    const acquired = after(after(start(), 2, ["S1"], { S1: { uses: 1 } }), 3, ["S1"], { S1: { uses: 1 } });
    let range = refresh(setRangePace(acquired, 5, day(1)), day(6));
    expect(review(range, 8)).toBe(5);
    range = after(after(range, 7, ["P1"], { P1: { chances: 1 } }), 9, ["P1"]);
    expect(review(range, 13)).toBe(4);
  });

  it("notes when and why the pace last changed", () => {
    const why = (range: LearnerRange, n = 8) => rangeView(refresh(range, day(n)), catalogue, day(n)).paceChange;
    const fresh = refresh(emptyRange("learner-1"), day(1));
    expect(why(fresh)).toBeNull();
    const acquired = after(after(fresh, 2, ["S1"], { S1: { uses: 1 } }), 3, ["S1"], { S1: { uses: 1 } });
    expect(why(acquired)).toEqual({ on: "2027-01-08", reason: "acquired" });
    // A week without a change keeps the last one.
    expect(why(refresh(acquired, day(8)), 20)).toEqual({ on: "2027-01-08", reason: "acquired" });
    const missed = after(after(fresh, 2, ["S1"], { S1: { chances: 1 } }), 3, ["P1"]);
    expect(why(missed)).toEqual({ on: "2027-01-08", reason: "not-used" });
    expect(why(setRangePace(fresh, 4, day(5)), 5)).toEqual({ on: "2027-01-05", reason: "learner" });
    expect(why(setRangePace(fresh, 2, day(5)), 5)).toBeNull();
  });

  it("keeps an extra item when the pace stays", () => {
    expect(refresh(takeExtraItem(start(), { catalogue, now: day(2) }), day(20)).focus).toHaveLength(3);
  });

  it("leaves out a conversation from an earlier week that was sent late", () => {
    const range = recordRangeUse(refresh(start(), day(8)), talk(day(3), ["S1"], { S1: { chances: 1 } }));
    expect(range.week!.talkDays).toEqual([]);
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
    const view = rangeView(range, catalogue, day(1));
    expect(view.focus.map((f) => [f.item.code, f.isNew])).toEqual([["S1", false], ["P1", true]]);
    expect(view.focus[0]!.item.explanation).toBe(catalogue.items[0]!.explanation);
    expect(view).toMatchObject({ pace: 2, conversation: ["S1", "P1"], canTakeExtra: true });
  });
});

describe("the Learner's sentences", () => {
  /** A conversation with one correct use of S1 in these words. */
  const said = (n: number, sentence: string, hour = 9) => ({ ...talk(day(n, hour), ["S1"]), items: { S1: { chances: 1, uses: [sentence], tries: [] } } });
  const view = (r: LearnerRange) => rangeView(r, catalogue, day(5));

  it("come with a Focus Item and stay when it is acquired, the last use first", () => {
    let range = start();
    expect(view(range).focus[0]).toMatchObject({ usedDays: 0, sentence: null });
    range = recordRangeUse(range, said(2, "The first one."));
    expect(view(range).focus[0]).toMatchObject({ usedDays: 1, sentence: "The first one." });
    range = refresh(recordRangeUse(range, said(4, "The second one.")), day(4));
    expect(view(range).acquired).toEqual([{ code: "S1", title: catalogue.items[0]!.title, since: "2027-01-04", sentence: "The second one." }]);
    // One sent late, and one with only a chance, do not replace it.
    range = recordRangeUse(recordRangeUse(range, said(3, "Sent late.")), talk(day(5), [], { S1: { chances: 1 } }));
    expect(view(range).acquired[0]!.sentence).toBe("The second one.");
  });

  it("puts the item acquired last first", () => {
    const acquired = [{ code: "S1", since: "2027-01-03" }, { code: "P1", since: "2027-01-05" }];
    expect(view({ ...start(), acquired }).acquired.map((a) => a.code)).toEqual(["P1", "S1"]);
  });

  it("are missing in a profile from before they were kept, until it is rebuilt", () => {
    const record = said(2, "The first one.");
    const range = JSON.parse(JSON.stringify(recordRangeUse(start(), record)));
    delete range.profile.items.S1.lastSentence;
    delete range.paceChange;
    const read = parseRange(range)!;
    expect(view(read)).toMatchObject({ paceChange: null, focus: [{ usedDays: 1, sentence: null }, {}] });
    expect(deriveRangeProfile([record]).items.S1!.lastSentence).toBe("The first one.");
  });
});

describe("the stored document", () => {
  it("from before the use of items was counted is read with nothing counted", () => {
    const { acquired: _a, week: _w, profile: _p, focus, ...rest } = start();
    const old = { ...rest, focus: focus.map(({ carriedOn: _c, usedOn: _u, ...f }) => f) };
    expect(parseRange(old)).toEqual({ ...start(), week: null });
  });

  it("is read back, and refused when it is not one", () => {
    const range = carryFocusItems(after(start(), 2, ["S1"], { S1: { uses: 1 } }), ["S1"], day(2));
    expect(parseRange(JSON.parse(JSON.stringify(range)))).toEqual(range);
    for (const bad of [null, {}, { ...range, schemaVersion: 99 }, { ...range, pace: 9 }, { ...range, focus: [{ code: "S1" }] }, { ...range, deferred: [1] }, { ...range, week: {} }, { ...range, profile: {} }, { ...range, acquired: [{}] }, { ...range, paceChange: { on: "2027-01-01", reason: "mood" } }]) {
      expect(parseRange(bad)).toBeNull();
    }
  });
});
