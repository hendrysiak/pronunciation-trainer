import { describe, expect, it } from "vitest";
import { chooseOpenings, grammarOpening, openingCodes, type GrammarTargetView, type ListedPhrase } from "../src/index";

const now = new Date("2027-01-10T10:00:00.000Z");
const focus = (n: number) => Array.from({ length: n }, (_, i) => ({ code: `RP${i + 1}`, title: `phrase ${i + 1}` }));
const grammar = { code: "GR1", title: "Present perfect" };
/** A phrase that comes back on this January day; null when it was never reviewed. */
const phrase = (code: string, due: number | null) =>
  ({ item: { code, phrase: code.toLowerCase() }, set: {}, card: due === null ? null : { due: `2027-01-${String(due).padStart(2, "0")}` } }) as unknown as ListedPhrase;
const chosen = (focusItems: number, phrases: ListedPhrase[], withGrammar = true) =>
  chooseOpenings({ focusItems: focus(focusItems), grammar: withGrammar ? grammar : null, phrases, now }).map((o) => o.code);

describe("chooseOpenings", () => {
  it("takes at most 4: up to 3 Focus Items, the Grammar Target, then the phrases due soonest", () => {
    const phrases = [phrase("PV1", 20), phrase("PV2", 12), phrase("PV3", 15), phrase("PV4", 9)];
    expect(chosen(2, phrases)).toEqual(["RP1", "RP2", "GR1", "PV4"]);
    expect(chosen(1, phrases)).toEqual(["RP1", "GR1", "PV4", "PV2"]);
    expect(chosen(0, phrases, false)).toEqual(["PV4", "PV2", "PV3", "PV1"]);
    expect(chosen(5, [])).toEqual(["RP1", "RP2", "RP3", "GR1"]);
  });

  it("gives a single place left to a phrase that is due, else to the Grammar Target", () => {
    expect(chosen(3, [phrase("PV1", 10)])).toEqual(["RP1", "RP2", "RP3", "PV1"]);
    expect(chosen(3, [phrase("PV1", 11)])).toEqual(["RP1", "RP2", "RP3", "GR1"]);
    expect(chosen(3, [phrase("PV1", 11)], false)).toEqual(["RP1", "RP2", "RP3", "PV1"]);
  });

  it("leaves out phrases never reviewed, and is empty when nothing was practised", () => {
    expect(chosen(0, [phrase("PV1", null)], false)).toEqual([]);
  });

  it("goes into a request as codes, without the kinds there are none of", () => {
    const openings = chooseOpenings({ focusItems: focus(1), grammar, phrases: [phrase("PV1", 10)], now });
    expect(openingCodes(openings)).toEqual({ focusItems: ["RP1"], grammar: "GR1", phrases: ["PV1"] });
    expect(openingCodes([])).toEqual({});
  });
});

describe("grammarOpening", () => {
  const target = (code: string, waiting: boolean) => ({ code, waiting }) as GrammarTargetView;
  it("is the Grammar Target whose turn it is to be practised, else the first active one", () => {
    const targets = [target("GR3", true), target("GR1", false), target("GR2", false)];
    expect(grammarOpening({ targets, start: { kind: "practice", code: "GR2" } })).toBe("GR2");
    expect(grammarOpening({ targets, start: null })).toBe("GR1");
    expect(grammarOpening({ targets: [target("GR3", true)], start: null })).toBeNull();
  });
});
