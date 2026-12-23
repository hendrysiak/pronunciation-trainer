import { describe, expect, it } from "vitest";
import {
  InvalidSubmission,
  deriveRangeProfile,
  countRangeRecord,
  emptyRange,
  emptyRangeProfile,
  loadGrammarCatalogue,
  emptyPhrases,
  listedPhrases,
  loadPhraseSets,
  loadRangeCatalogue,
  parseRangeRecord,
  parseRangeText,
  rangeFeedback,
  rangeQuestion,
  readRangeAnalysis,
  refreshRange,
  type RangeRecord,
  phraseGrade,
  reviewPhrase,
  takeOf,
  takePhraseSet,
  type Turn,
} from "../src/index";
import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };
import phraseSetsJson from "../../content/phrase-sets.v1.json" with { type: "json" };
import rangeJson from "../../content/range-catalogue.v1.json" with { type: "json" };

const grammar = loadGrammarCatalogue(grammarJson);
const catalogue = loadRangeCatalogue(rangeJson, grammar);
const phraseSets = loadPhraseSets(phraseSetsJson, catalogue);
const content = { range: catalogue, grammar, phraseSets };
const NOW = new Date("2027-01-04T10:00:00.000Z");
const range = { ...refreshRange(emptyRange("learner-1"), { catalogue, now: NOW }), acquired: [{ code: "RP40", since: "2027-01-02" }] };
/** Focus: RS1 (third conditional) and RP2 (it turned out). Acquired: RP40 (from scratch). Watched: the other structures. */
const phrases = emptyPhrases("learner-1");
const question = rangeQuestion({ range, phrases }, [], content);
const lines: Turn[] = [
  { speaker: "partner", text: "What happened? I heard it turned out badly." },
  { speaker: "learner", text: "We didn't test it. So we didn't catch the bug. It turned out that the backup was empty." },
  { speaker: "partner", text: "And then?" },
  { speaker: "learner", text: "We wrote it from scratch. If we would have checked it, we would have known. It was turn out fine." },
];
const read = (items: unknown[], suggestions: unknown[] = []) => readRangeAnalysis({ items, suggestions, phrases: [] }, lines, question);
const marks = (code: string, m: object) => ({ code, uses: [], tries: [], chances: [], ...m });
const suggestion = (s: object = {}) => ({
  code: "RS1",
  sentence: "We didn't test it. So we didn't catch the bug.",
  richer: "If we had tested it, we would have caught the bug.",
  note: "Jedno zdanie pokazuje przyczynę i skutek.",
  ...s,
});

describe("what Claude is asked about", () => {
  it("is the Focus Items, the Acquired Items and the structures still queued", () => {
    const codes = (items: { code: string }[]) => items.map((i) => i.code);
    expect(codes(question.focus)).toEqual(["RS1", "RP2"]);
    expect(codes(question.acquired)).toEqual(["RP40"]);
    expect(question.watched.every((i) => i.kind === "structure")).toBe(true);
    expect(codes(question.watched)).not.toContain("RS1");
    // Swapped during the conversation, but the partner made room for it.
    expect(codes(rangeQuestion({ range, phrases }, [{ kind: "focus", code: "RP41", title: "" }], content).focus)).toContain("RP41");
  });
});

describe("reading Claude's analysis", () => {
  it("counts uses, tries and other chances", () => {
    expect(
      read([
        marks("RP2", {
          uses: ["It turned out that the backup was empty."],
          tries: [{ sentence: "It was turn out fine.", corrected: "It turned out fine." }],
        }),
        marks("RP40", { uses: ["we wrote it from scratch"] }),
        marks("RS1", {
          tries: [{ sentence: "If we would have checked it, we would have known.", corrected: "If we had checked it, we would have known." }],
          chances: ["We didn't test it"],
        }),
      ]),
    ).toEqual({
      items: {
        RP2: { chances: 1, uses: ["It turned out that the backup was empty."], tries: [{ sentence: "It was turn out fine.", corrected: "It turned out fine." }] },
        RP40: { chances: 1, uses: ["we wrote it from scratch"], tries: [] },
        RS1: { chances: 1, uses: [], tries: [{ sentence: "If we would have checked it, we would have known.", corrected: "If we had checked it, we would have known." }] },
      },
      suggestions: [],
      phrases: [],
    });
  });

  it("drops unknown items and quotes the Learner never said, the partner's words included", () => {
    expect(
      read(
        [
          marks("RP999", { uses: ["It turned out that the backup was empty."] }),
          // Queued phrases are not asked about.
          marks("RP41", { chances: ["We didn't test it"] }),
          marks("RP2", { uses: ["I heard it turned out badly.", "It turned out great."], chances: ["never said", " "] }),
        ],
        [suggestion({ sentence: "We never tested it." }), suggestion({ code: "RP999" }), suggestion({ code: "RS2" })],
      ),
    ).toEqual({ items: {}, suggestions: [], phrases: [] });
  });

  it("counts a phrase only in one of its forms", () => {
    expect(read([marks("RP2", { uses: ["It was turn out fine.", "We didn't test it."] })])!.items.RP2!.uses).toEqual(["It was turn out fine."]);
    expect(read([marks("RP2", { tries: [{ sentence: "It was turn out fine.", corrected: "It was fine." }] })])!.items).toEqual({});
  });

  it("counts one place once: a try before a use, a use before a chance", () => {
    const sentence = "If we would have checked it, we would have known.";
    const { items } = read([marks("RS1", { uses: [sentence], tries: [{ sentence, corrected: "If we had checked it, we would have known." }], chances: [sentence, "we would have known"] })])!;
    expect(items.RS1).toMatchObject({ chances: 0, uses: [], tries: [{ sentence }] });
    expect(read([marks("RP2", { uses: ["It turned out that the backup was empty.", "it turned out that"], chances: ["the backup was empty"] })])!.items.RP2).toMatchObject({ chances: 1, uses: [expect.any(String)] });
  });

  it("takes no tries for a structure that is only watched", () => {
    expect(read([marks("RS2", { tries: [{ sentence: "We didn't test it.", corrected: "We hadn't tested it." }], chances: ["We didn't test it"] })])!.items).toEqual({
      RS2: { chances: 1, uses: [], tries: [] },
    });
  });

  it("keeps at most 3 suggestions, one for a sentence, each a chance", () => {
    const sentences = ["We didn't test it.", "So we didn't catch the bug.", "We wrote it from scratch.", "And we would have known"];
    const { items, suggestions } = read([], [suggestion(), suggestion(), ...sentences.map((sentence) => suggestion({ sentence }))])!;
    expect(suggestions.map((s) => s.sentence)).toEqual([suggestion().sentence, ...sentences.slice(0, 2)]);
    expect(items.RS1!.chances).toBe(1);
  });

  it("drops a suggestion that changes nothing, lacks the phrase, has no note, or is for a sentence that already uses it", () => {
    const it_turned = "It turned out that the backup was empty.";
    const bad = [
      suggestion({ richer: "We didn't test it, so we didn't catch the bug!" }),
      suggestion({ code: "RP2", richer: "In the end we didn't catch the bug." }),
      suggestion({ note: " " }),
      suggestion({ code: "RP2", sentence: it_turned, richer: "As it turned out, the backup was empty." }),
    ];
    expect(read([], bad)!.suggestions).toEqual([]);
  });

  it("is null when the answer does not follow the schema", () => {
    for (const bad of [null, {}, { items: [] }, { items: [{ code: "RS1" }], suggestions: [], phrases: [] }, { items: [], suggestions: [{}], phrases: [] }, { items: [], suggestions: [], phrases: [{}] }]) expect(readRangeAnalysis(bad, lines, question)).toBeNull();
  });
});

describe("Phrase Set items in a conversation", () => {
  /** PS1 and PS2 taken; the first two items of PS1 and the first of PS2 reviewed. */
  const [one, two] = phraseSets.sets;
  const items = [one!.items[0]!, one!.items[1]!, two!.items[0]!];
  let learner = [one!, two!].reduce((p, s) => takePhraseSet(p, s.code, NOW), phrases);
  items.forEach((item, i) => {
    learner = reviewPhrase(learner, phraseSets, { id: `review-${i}`, code: item.code, grade: phraseGrade(i === 1 ? "missing" : "correct", false) }, NOW);
  });
  const ask = (carried: string[]) => rangeQuestion({ range, phrases: learner }, carried.map((code) => ({ kind: "phrase", code, title: "" })), content);

  it("are looked for when they were reviewed before: those carried first, then the soonest due", () => {
    expect(listedPhrases(phraseSets, learner)).toHaveLength(10);
    expect(ask([]).phrases.map((i) => i.code)).toEqual([items[1]!.code, items[0]!.code, items[2]!.code]);
    expect(ask([items[2]!.code]).phrases[0]).toBe(items[2]);
  });

  it("count once each, and only with a quote of the Learner's words", () => {
    const [a, b, c] = items.map((i) => i.code) as [string, string, string];
    const answer = [
      { code: a, sentence: "I heard it turned out badly." },
      { code: a, sentence: "we wrote it from scratch" },
      { code: a, sentence: "We didn't test it." },
      { code: b, sentence: "I never said this." },
      { code: "PV999", sentence: "We didn't test it." },
      { code: c, sentence: " " },
    ];
    expect(readRangeAnalysis({ items: [], suggestions: [], phrases: answer }, lines, ask([]))!.phrases).toEqual([{ code: a, sentence: "we wrote it from scratch" }]);
  });
});

describe("a conversation to have again", () => {
  it("is kept with its openings, measures and suggestions", () => {
    const measures = { behaviour: "disagrees", pace: null, weakWords: ["three"] } as const;
    const request = parseRangeText({ id: "talk-0001", at: "2027-01-04T09:00:00.000Z", lines, phrases: ["PV1"], take: { scenarioId: "stand-up", isSecond: false, ...measures } }, content, NOW);
    const feedback = { uses: [], tries: [], phrases: [], suggestions: [{ title: "T", sentence: "a", richer: "b", note: "c" }] };
    expect(takeOf(request, feedback)).toEqual({
      id: "talk-0001", at: "2027-01-04T09:00:00.000Z", scenarioId: "stand-up", ...measures,
      openings: [{ kind: "phrase", code: "PV1", title: "figure out" }],
      suggestions: [{ title: "T", sentence: "a", richer: "b" }],
    });
    expect(takeOf({ ...request, take: null }, feedback)).toBeNull();
  });
});

describe("a conversation to analyse", () => {
  const body = { id: "talk-0001", at: "2027-01-04T09:00:00.000Z", lines, focusItems: ["RS1"] };

  it("is read with the time it was held, never in the future", () => {
    expect(parseRangeText(body, content, NOW)).toEqual({ id: body.id, at: body.at, lines, openings: [{ kind: "focus", code: "RS1", title: catalogue.items.find((i) => i.code === "RS1")!.title }], take: null });
    expect(parseRangeText({ ...body, at: "2030-01-01T00:00:00.000Z", focusItems: undefined }, content, NOW)).toMatchObject({ at: NOW.toISOString(), openings: [] });
    for (const bad of [{ id: "x" }, { at: "yesterday" }, { at: undefined }, { lines: [] }, { lines: [lines[0]] }, { focusItems: ["RP999"] }, { phrases: ["PV999"] }, { take: {} }, { extra: 1 }]) {
      expect(() => parseRangeText({ ...body, ...bad }, content, NOW)).toThrow(InvalidSubmission);
    }
  });
});

describe("the records", () => {
  const record = (id: string, createdAt: string, items: RangeRecord["items"]): RangeRecord => ({
    id,
    learnerId: "learner-1",
    schemaVersion: 1,
    createdAt,
    catalogueVersion: 1,
    promptVersion: 1,
    model: "m",
    carried: ["RS1"],
    practised: ["RS1", "RP2"],
    items,
    suggestions: [{ code: "RS1", sentence: "a", richer: "b", note: "c" }],
    phrases: [{ code: "PV1", sentence: "I figured it out." }],
  });
  const first = record("talk-0001", "2027-01-04T09:00:00.000Z", { RP2: { chances: 2, uses: ["It turned out fine."], tries: [] }, RS3: { chances: 1, uses: ["I should have."], tries: [] } });
  const second = record("talk-0002", "2027-01-06T09:00:00.000Z", { RP2: { chances: 1, uses: [], tries: [{ sentence: "x", corrected: "y" }] } });

  it("add up to the Range Profile, whatever order they come in and however often", () => {
    const profile = deriveRangeProfile([second, first, first]);
    expect(profile.items.RP2).toEqual({ chances: 3, uses: 1, tries: 1, lastChance: "2027-01-06", lastUse: "2027-01-04", lastTry: "2027-01-06", lastSentence: "It turned out fine." });
    expect([second, first, second].reduce(countRangeRecord, emptyRangeProfile()).items).toEqual(profile.items);
  });

  it("show the Learner the practised items only", () => {
    expect(rangeFeedback(first, content)).toEqual({
      uses: [{ title: "It turns out / it turned out", sentence: "It turned out fine." }],
      tries: [],
      suggestions: [{ title: "Third conditional: if + had done, would have done", sentence: "a", richer: "b", note: "c" }],
      phrases: [{ title: "figure out", sentence: "I figured it out." }],
    });
  });

  it("are read back, and refused when they are not one", () => {
    expect(parseRangeRecord(JSON.parse(JSON.stringify(first)))).toEqual(first);
    const { phrases: _, ...older } = first;
    expect(parseRangeRecord(older)).toEqual({ ...first, phrases: [] });
    for (const bad of [null, { ...first, items: { RS1: {} } }, { ...first, createdAt: "x" }, { ...first, suggestions: [{}] }, { ...first, carried: null }]) expect(parseRangeRecord(bad)).toBeNull();
  });
});
