import { describe, expect, it } from "vitest";
import { attemptFromAzure, type LearnerPhrases, type LearnerRange, type RangeAnalysisResponse, type RangeRecord, type RangeResponse, type ScenarioLibraryView } from "@pronunciation-trainer/core";
import hello from "../../core/test/fixtures/azure-hello.json";
import { handle, type Deps } from "../src/app";
import { createDataStore, PHRASES, RANGE, rangePath } from "../src/data-store";
import { dailyLimit, DEFAULT_DAILY_LIMIT } from "../src/limits";
import { LlmError } from "../src/llm";
import { asOwner, baseDeps, catalogue, config, content, fakeLlm, get, MemoryStorage, postJson } from "./helpers";

function setup(answers: unknown[] = [{ line: "And then what happened?" }]) {
  const storage = new MemoryStorage();
  const llm = fakeLlm(answers);
  let time = new Date("2027-01-04T09:00:00.000Z");
  const deps: Deps = {
    ...baseDeps,
    llm,
    data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => time }),
    now: () => time,
  };
  const call = async <T = RangeResponse>(req: Request) => {
    const res = await handle(req, deps);
    return { status: res.status, body: (await res.json()) as T };
  };
  const focus = async (req: Request) => (await call(req)).body.range.focus.map((f) => f.item.code);
  return { storage, llm, call, focus, travel: (iso: string) => (time = new Date(iso)) };
}
const range = () => get("/range", asOwner());

describe("GET /range", () => {
  it("picks the first Focus Items, stores them, and does not write again when nothing changed", async () => {
    const { storage, call } = setup();
    const { status, body } = await call(range());
    expect(status).toBe(200);
    expect(body.range).toMatchObject({ pace: 2, conversation: ["RS1", "RP2"], canTakeExtra: true });
    expect(body.range.focus.map((f) => [f.item.title, f.isNew])).toEqual([
      ["Third conditional: if + had done, would have done", true],
      ["It turns out / it turned out", true],
    ]);
    const { sha } = storage.files.get(RANGE)!;
    await call(range());
    expect(storage.files.get(RANGE)!.sha).toBe(sha);
  });

  it("gives the items a conversation carried their turn after the others", async () => {
    const { call } = setup();
    await call(range());
    const talk = { id: "talk-1", scenarioId: "stand-up", focusItems: ["RS1"] };
    expect((await call(postJson("/scenarios/talks", talk))).status).toBe(201);
    expect((await call<ScenarioLibraryView>(get("/scenarios", asOwner()))).body.talkCounts).toEqual({ "stand-up": 1 });
    expect((await call(range())).body.range.conversation).toEqual(["RP2", "RS1"]);
  });

  it("never replaces a stored range it cannot read", async () => {
    const { storage, call } = setup();
    storage.put(RANGE, "{ broken");
    expect((await call(range())).status).toBe(502);
    expect((await call(postJson("/range/pace", { pace: 3 }))).status).toBe(502);
    expect(storage.files.get(RANGE)!.content).toBe("{ broken");
  });

  it("is 503 without the data repo", async () => {
    expect((await handle(range(), baseDeps)).status).toBe(503);
  });
});

describe("changing the Focus Items", () => {
  it("sets the pace, takes one extra item, swaps one and marks a card as finished", async () => {
    const { call, focus } = setup();
    // Also as the very first request: the places are filled before the extra one.
    expect(await focus(postJson("/range/pace", { extra: true }))).toEqual(["RS1", "RP2", "RS2"]);
    expect(await focus(postJson("/range/pace", { extra: true }))).toHaveLength(3);
    expect(await focus(postJson("/range/swap", { code: "RP2" }))).toEqual(["RS1", "RP23", "RS2"]);
    const { body } = await call(postJson("/range/introduced", { code: "RS1" }));
    expect(body.range.focus.map((f) => f.isNew)).toEqual([false, true, true]);
    const slower = await call(postJson("/range/pace", { pace: 1 }));
    expect(slower.body.range).toMatchObject({ pace: 1, paceChange: { on: "2027-01-04", reason: "learner" }, conversation: ["RS1"] });
  });

  it("is 400 for a pace out of range or an unknown item", async () => {
    const { storage, call } = setup();
    expect((await call(postJson("/range/pace", { pace: 7 }))).status).toBe(400);
    expect((await call(postJson("/range/swap", { code: "RP999" }))).status).toBe(400);
    expect((await call(postJson("/range/introduced", {}))).status).toBe(400);
    expect((await call(postJson("/scenarios/talks", { id: "talk-1", scenarioId: "stand-up", focusItems: ["RP999"] }))).status).toBe(400);
    expect(storage.files.size).toBe(0);
  });
});

describe("a conversation with Focus Items", () => {
  const scenario = content.scenarios.scenarios[0]!;
  const history = [{ speaker: "partner", text: scenario.opening }, { speaker: "learner", text: "We had an outage." }];
  const turn = (focusItems?: unknown) => postJson("/conversation/turn", { scenarioId: scenario.id, history, ...(focusItems === undefined ? {} : { focusItems }) });

  it("tells the partner to make room for them without saying them first", async () => {
    const { llm, call } = setup();
    expect(await call(turn(["RS1", "RP2"]))).toEqual({ status: 200, body: { line: "And then what happened?", ended: false } });
    const { prompt } = llm.requests[0]!;
    expect(prompt).toContain("do not use any of them in your own line until the learner has said it");
    for (const code of ["RS1", "RP2"]) {
      const item = content.range.items.find((i) => i.code === code)!;
      expect(prompt).toContain(item.title);
      expect(prompt).toContain(item.fits);
    }
    expect(prompt).toContain("wording: turned out, turns out");
  });

  it("says nothing about them when there are none", async () => {
    const { llm, call } = setup();
    await call(turn());
    await call(turn([]));
    expect(llm.requests[1]!.prompt).toBe(llm.requests[0]!.prompt);
    expect(llm.requests[0]!.prompt).not.toContain("practising the phrases");
    expect(llm.requests[0]!.prompt).not.toContain("What the learner is practising");
  });

  it("is 400 for an unknown item, one named twice, or more than 3", async () => {
    const { llm, call } = setup();
    for (const bad of [["RP999"], ["RS1", "RS1"], ["RS1", "RS2", "RS3", "RS4"], "RS1"]) expect((await call(turn(bad))).status).toBe(400);
    expect(llm.requests).toHaveLength(0);
  });
});

describe("POST /range/analyse", () => {
  const TALK = {
    id: "talk-0001",
    at: "2027-01-04T08:55:00.000Z",
    lines: [
      { speaker: "partner", text: "So what happened?" },
      { speaker: "learner", text: "We didn't test it. So we didn't catch the bug. It turned out that the backup was empty." },
    ],
    focusItems: ["RS1", "RP2"],
  };
  const SUGGESTION = {
    code: "RS1",
    sentence: "We didn't test it. So we didn't catch the bug.",
    richer: "If we'd tested it, we would have caught the bug.",
    note: "Jedno zdanie łączy przyczynę ze skutkiem.",
  };
  /** As Haiku answers, with an invented quote and an unknown item. */
  const ANSWER = {
    items: [
      { code: "RP2", uses: ["It turned out that the backup was empty."], tries: [], chances: ["we had no idea"] },
      { code: "RS1", uses: ["If I had known, I would have come."], tries: [], chances: ["We didn't test it"] },
      { code: "RS3", uses: [], tries: [], chances: ["we didn't catch the bug"] },
      { code: "RP999", uses: [], tries: [], chances: ["We didn't test it"] },
    ],
    suggestions: [{ ...SUGGESTION, sentence: "We never test anything." }, { ...SUGGESTION, code: "RP999" }, SUGGESTION],
    phrases: [],
  };
  const FEEDBACK = {
    uses: [{ title: "It turns out / it turned out", sentence: "It turned out that the backup was empty." }],
    tries: [],
    suggestions: [
      { title: "Third conditional: if + had done, would have done", sentence: SUGGESTION.sentence, richer: SUGGESTION.richer, note: SUGGESTION.note },
    ],
    phrases: [],
  };

  function analysing(answers: unknown[] = [ANSWER]) {
    const s = setup(answers);
    const analyse = (talk: object = {}) => s.call<RangeAnalysisResponse>(postJson("/range/analyse", { ...TALK, ...talk }));
    const stored = () => JSON.parse(s.storage.files.get(RANGE)!.content) as LearnerRange;
    return { ...s, analyse, stored };
  }

  it("stores the checked analysis with the prompt version, counts it and answers with what to show", async () => {
    const { storage, llm, call, analyse, stored } = analysing();
    await call(range());
    expect(await analyse()).toEqual({ status: 201, body: { feedback: FEEDBACK } });
    const record = JSON.parse(storage.files.get(rangePath("2027-01-04"))!.content) as RangeRecord;
    expect(record).toEqual({
      id: "talk-0001",
      learnerId: "learner-1",
      schemaVersion: 1,
      createdAt: TALK.at,
      catalogueVersion: 1,
      promptVersion: 2,
      model: "claude-haiku-5-5",
      carried: ["RS1", "RP2"],
      practised: ["RS1", "RP2"],
      items: {
        RP2: { chances: 1, uses: ["It turned out that the backup was empty."], tries: [] },
        RS1: { chances: 1, uses: [], tries: [] },
        RS3: { chances: 1, uses: [], tries: [] },
      },
      suggestions: [SUGGESTION],
      phrases: [],
    });
    expect(stored().profile.items.RP2).toMatchObject({ chances: 1, uses: 1, lastUse: "2027-01-04" });
    expect(stored().focus.map((f) => [f.code, f.usedOn])).toEqual([["RS1", []], ["RP2", ["2027-01-04"]]]);

    const [request] = llm.requests;
    expect(request!.purpose).toBe("range");
    const [practised, watched] = request!.prompt.split("Only watched:");
    expect(practised).toContain("RP2, It turns out / it turned out (wording: turned out, turns out");
    expect(practised).not.toContain("- RS3,");
    expect(watched).toContain("- RS3,");
    expect(watched).toContain("Learner: We didn't test it.");
  });

  it("acquires an item used on 2 different days and picks the next one at once", async () => {
    const { call, analyse, stored, travel } = analysing();
    await call(range());
    await analyse();
    travel("2027-01-05T09:00:00.000Z");
    await analyse({ id: "talk-0002", at: "2027-01-05T08:55:00.000Z" });
    expect(stored().acquired).toEqual([{ code: "RP2", since: "2027-01-05" }]);
    const { body } = await call(range());
    expect(body.range.focus.map((f) => f.item.code)).toEqual(["RS1", "RP23"]);
    expect(body.range.acquired).toEqual([
      { code: "RP2", title: "It turns out / it turned out", since: "2027-01-05", sentence: "It turned out that the backup was empty." },
    ]);
  });

  it("does not count warm-up sentences or a suggestion said aloud", async () => {
    const { storage, call, stored } = analysing();
    await call(range());
    const before = stored();
    const attempt = { ...attemptFromAzure(hello, "Hello"), recognizedText: "It turned out fine." };
    for (const activity of ["free-practice", "targeted-practice"]) {
      expect((await call(postJson("/attempts", { attempts: [{ activity, audioSeconds: 2, attempt }] }))).status).toBe(201);
    }
    await call(postJson("/range/introduced", { code: "RP2" }));
    expect(stored().profile).toEqual(before.profile);
    expect(stored().focus.flatMap((f) => f.usedOn)).toEqual([]);
    expect([...storage.files.keys()].some((p) => p.startsWith("range/"))).toBe(false);
  });

  it("asks Haiku and counts once when the conversation is sent again, also on another day", async () => {
    const { storage, llm, analyse, stored, travel } = analysing();
    storage.beforeWrite = (path) => {
      if (path === RANGE) throw new Error("GitHub is down");
    };
    expect((await analyse()).status).toBe(502);
    storage.beforeWrite = undefined;
    travel("2027-01-06T09:00:00.000Z");
    for (let i = 0; i < 2; i++) expect(await analyse()).toEqual({ status: 200, body: { feedback: FEEDBACK } });
    expect(llm.requests).toHaveLength(1);
    expect(stored().profile.items.RP2!.uses).toBe(1);
  });

  it("counts a correct use of a Phrase Set item as a review; one without a real quote, or not used, changes nothing", async () => {
    const correct = (code: string) => ({ code, result: "correct", corrected: "", feedback: "" });
    const [one, two, three] = content.phraseSets.sets[0]!.items.map((i) => i.code) as [string, string, string];
    const quotes = [
      { code: one, sentence: "It turned out that the backup was empty." },
      { code: two, sentence: "I never said this." },
      { code: "PV999", sentence: "We didn't test it." },
    ];
    const { storage, llm, call, analyse, travel } = analysing([correct(one), correct(two), correct(three), { ...ANSWER, phrases: quotes }]);
    const cards = () => (JSON.parse(storage.files.get(PHRASES)!.content) as LearnerPhrases).cards;
    await call(postJson("/phrases/sets", { code: "PS1" }));
    for (const code of [one, two, three]) await call(postJson("/phrases/check", { id: `review-${code.toLowerCase()}`, code, sentence: "Said well.", hinted: false }));
    const before = cards();
    travel("2027-01-08T09:00:00.000Z");
    const talk = { id: "talk-0009", at: "2027-01-08T08:55:00.000Z", phrases: [three] };
    const { body } = await analyse(talk);
    expect(body.feedback.phrases).toEqual([{ title: content.phraseSets.sets[0]!.items[0]!.phrase, sentence: quotes[0]!.sentence }]);
    expect(cards()[one]).toMatchObject({ reps: 2, lapses: 0, lastReview: "talk-0009" });
    expect(cards()[one]!.due > before[one]!.due).toBe(true);
    expect([cards()[two], cards()[three]]).toEqual([before[two], before[three]]);
    // The one the conversation made room for comes first.
    expect(llm.requests.at(-1)!.prompt).toMatch(new RegExp(`Phrases learned before:\\n- ${three}, `));

    await analyse(talk);
    expect(cards()[one]!.reps).toBe(2);
  });

  it("keeps the latest conversation for a Second Take until that one is held", async () => {
    const { call, analyse, travel } = analysing();
    const take = { scenarioId: "stand-up", isSecond: false, behaviour: "disagrees", pace: null, weakWords: ["three"] };
    const offered = async () => (await call(range())).body.range.take;
    await analyse({ take, focusItems: ["RS1"], grammar: "GR1" });
    expect(await offered()).toMatchObject({
      id: TALK.id,
      scenarioId: "stand-up",
      behaviour: "disagrees",
      weakWords: ["three"],
      openings: [{ kind: "focus", code: "RS1" }, { kind: "grammar", code: "GR1" }],
      suggestions: [{ title: FEEDBACK.suggestions[0]!.title, sentence: SUGGESTION.sentence, richer: SUGGESTION.richer }],
    });
    // A change to the Focus Items does not lose it.
    await call(postJson("/range/pace", { pace: 3 }));
    travel("2027-01-05T09:00:00.000Z");
    expect(await offered()).toMatchObject({ id: TALK.id });
    await analyse({ id: "talk-0002", at: "2027-01-05T08:55:00.000Z", take: { ...take, isSecond: true } });
    expect(await offered()).toBeNull();
    expect((await analyse({ id: "talk-0003", take: { ...take, behaviour: "shouts" } })).status).toBe(400);
  });

  it("is empty when nothing would have fitted", async () => {
    const { analyse } = analysing([{ items: [], suggestions: [], phrases: [] }]);
    expect((await analyse()).body.feedback).toEqual({ uses: [], tries: [], suggestions: [], phrases: [] });
  });

  it("rebuilds the Range Profile from the records and keeps the Focus Items", async () => {
    const { storage, call, analyse, stored } = analysing();
    await call(range());
    await analyse();
    const before = stored();
    storage.put(RANGE, JSON.stringify({ ...before, profile: { items: {}, counted: [] } }));
    storage.put(rangePath("2027-01-03"), "not a record\n");
    expect((await call(postJson("/range/rebuild", {}))).status).toBe(200);
    expect(stored()).toEqual(before);
  });

  it("is 400 for a bad request, 502 when Claude fails or answers badly, 503 without the key", async () => {
    const { storage, llm, analyse } = analysing([{ items: "none" }, new LlmError("unavailable", "529")]);
    expect((await analyse({ lines: [] })).status).toBe(400);
    expect((await analyse({ focusItems: ["RP999"] })).status).toBe(400);
    expect(llm.requests).toHaveLength(0);
    expect(await analyse()).toEqual({ status: 502, body: { error: "llm_unavailable" } });
    expect(await analyse()).toEqual({ status: 502, body: { error: "llm_unavailable" } });
    expect(storage.files.size).toBe(0);
    expect((await handle(postJson("/range/analyse", TALK), { ...baseDeps, data: createDataStore(storage, "x", { catalogue }) })).status).toBe(503);
  });

  it("has its own daily limit", () => {
    expect(dailyLimit("POST /range/analyse")).toBeLessThan(DEFAULT_DAILY_LIMIT);
  });
});
