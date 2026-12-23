import { describe, expect, it } from "vitest";
import { checkQuestions, type CheckAnswer, type GrammarAnalysisResponse, type GrammarResponse, type LearnerGrammar } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { createDataStore, GRAMMAR, grammarPath } from "../src/data-store";
import { dailyLimit, DEFAULT_DAILY_LIMIT } from "../src/limits";
import { LlmError } from "../src/llm";
import { asOwner, baseDeps, catalogue, config, content, fakeLlm, get, MemoryStorage, postJson } from "./helpers";

const NOW = new Date("2026-12-23T09:00:00.000Z");
const TEXT = {
  id: "talk-0001",
  source: "conversation",
  lines: [
    { speaker: "partner", text: "How long have you been on the team?" },
    { speaker: "learner", text: "I work here since March. Before that I worked in Krakow for two years." },
  ],
};
/** As recorded from Haiku, with one quote the learner never said. */
const ANSWER = {
  items: [
    { code: "GR2", errors: [{ words: "I work here", sentence: "I work here since March.", corrected: "I have worked here since March." }], correct: [] },
    { code: "GR8", errors: [], correct: ["since March", "for two years"] },
    { code: "GR1", errors: [{ words: "have seen", sentence: "I have seen it yesterday.", corrected: "I saw it yesterday." }], correct: ["I worked in Krakow"] },
  ],
};
const ITEMS = {
  GR2: { errors: 1, opportunities: 1, examples: [{ sentence: "I work here since March.", corrected: "I have worked here since March." }] },
  GR1: { errors: 0, opportunities: 1, examples: [] },
  GR8: { errors: 0, opportunities: 2, examples: [] },
};

function setup(answers: unknown[] = [ANSWER]) {
  const storage = new MemoryStorage();
  const llm = fakeLlm(answers);
  const deps: Deps = {
    ...baseDeps,
    llm,
    data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => NOW }),
    now: () => NOW,
  };
  const call = async <T>(req: Request) => {
    const res = await handle(req, deps);
    return { status: res.status, body: (await res.json()) as T };
  };
  const stored = () => JSON.parse(storage.files.get(GRAMMAR)!.content) as LearnerGrammar;
  return { storage, llm, deps, call, stored };
}
const grammar = () => get("/grammar", asOwner());

function answersWrongFor(code: string): CheckAnswer[] {
  const answers: CheckAnswer[] = [];
  for (let next; (next = checkQuestions(content.grammarCheck(), content.grammar, answers)[0]); ) {
    answers.push({ question: next.id, answer: next.code === code ? "" : next.answer });
  }
  return answers;
}

describe("POST /grammar/analyse", () => {
  it("turns Haiku's marks into occurrences and opportunities, stored with the prompt version", async () => {
    const { storage, llm, call, stored } = setup();
    const { status, body } = await call<GrammarAnalysisResponse>(postJson("/grammar/analyse", TEXT));
    expect(status).toBe(201);
    expect(body.analysis).toEqual({
      id: "talk-0001",
      learnerId: "learner-1",
      schemaVersion: 1,
      createdAt: NOW.toISOString(),
      catalogueVersion: 1,
      source: "conversation",
      promptVersion: 1,
      model: "claude-haiku-5-5",
      items: ITEMS,
    });
    expect(storage.files.get(grammarPath("2026-12-23"))!.content).toBe(`${JSON.stringify(body.analysis)}\n`);
    expect(stored().days).toEqual({ "2026-12-23": ITEMS });

    const [request] = llm.requests;
    expect(request!.purpose).toBe("grammar");
    expect(request!.prompt).toContain("Learner: I work here since March.");
    expect(request!.prompt).toContain(content.grammar.items[16]!.opportunity);
  });

  it("asks Haiku and counts once when the same text is sent again", async () => {
    const { llm, call, stored } = setup();
    await call(postJson("/grammar/analyse", TEXT));
    const again = await call<GrammarAnalysisResponse>(postJson("/grammar/analyse", TEXT));
    expect(again.status).toBe(200);
    expect(again.body.analysis.items).toEqual(ITEMS);
    expect(llm.requests).toHaveLength(1);
    expect(stored().days["2026-12-23"]).toEqual(ITEMS);
  });

  it("finishes a try that stored the record but not the profile", async () => {
    const { storage, llm, call, stored } = setup();
    storage.beforeWrite = (path) => {
      if (path === GRAMMAR) throw new Error("GitHub is down");
    };
    expect((await call(postJson("/grammar/analyse", TEXT))).status).toBe(502);
    storage.beforeWrite = undefined;
    expect((await call(postJson("/grammar/analyse", TEXT))).status).toBe(200);
    expect(llm.requests).toHaveLength(1);
    expect(stored().days["2026-12-23"]).toEqual(ITEMS);
  });

  it("adds up several texts of one day", async () => {
    const { call, stored } = setup();
    await call(postJson("/grammar/analyse", TEXT));
    await call(postJson("/grammar/analyse", { ...TEXT, id: "talk-0002", source: "writing" }));
    expect(stored().days["2026-12-23"]!.GR2).toMatchObject({ errors: 2, opportunities: 2 });
  });

  it("is 400 for a bad request, 502 when Claude fails or answers badly, 503 without the key", async () => {
    const { storage, llm, call } = setup([{ items: "none" }, new LlmError("unavailable", "529")]);
    expect((await call(postJson("/grammar/analyse", { ...TEXT, lines: [] }))).status).toBe(400);
    expect(llm.requests).toHaveLength(0);
    expect(await call(postJson("/grammar/analyse", TEXT))).toEqual({ status: 502, body: { error: "llm_unavailable" } });
    expect(await call(postJson("/grammar/analyse", TEXT))).toEqual({ status: 502, body: { error: "llm_unavailable" } });
    expect(storage.files.size).toBe(0);
    const { deps } = setup();
    expect((await handle(postJson("/grammar/analyse", TEXT), { ...deps, llm: null })).status).toBe(503);
    expect((await handle(postJson("/grammar/analyse", TEXT), { ...deps, data: null })).status).toBe(503);
  });

  it("has its own daily limit", () => {
    expect(dailyLimit("POST /grammar/analyse")).toBeLessThan(DEFAULT_DAILY_LIMIT);
  });
});

describe("POST /grammar/check", () => {
  it("scores the closed answers and answers with the first Grammar Profile", async () => {
    const { storage, llm, call } = setup();
    const { status, body } = await call<GrammarResponse>(postJson("/grammar/check", { id: "check-001", answers: answersWrongFor("GR7") }));
    expect(status).toBe(201);
    expect(body.profile.checkedAt).toBe(NOW.toISOString());
    expect(body.profile.entries[0]).toMatchObject({ code: "GR7", errors: 5, opportunities: 5, frequency: 1 });
    expect(body.profile.entries[0]!.examples[2]).toEqual({ sentence: "We arrived ___ the airport two hours early.", corrected: "We arrived at the airport two hours early." });
    expect(JSON.parse(storage.files.get(grammarPath("2026-12-23"))!.content)).toMatchObject({ source: "check", checkVersion: 1 });
    expect(llm.requests).toHaveLength(0);
    expect((await call<GrammarResponse>(grammar())).body).toEqual(body);
  });

  it("is 400 for an unfinished check", async () => {
    const { storage, call } = setup();
    expect((await call(postJson("/grammar/check", { id: "check-001", answers: [] }))).status).toBe(400);
    expect(storage.files.size).toBe(0);
  });
});

describe("GET /grammar", () => {
  it("is an empty profile for a new Learner, without writing anything", async () => {
    const { storage, call } = setup();
    const { status, body } = await call<GrammarResponse>(grammar());
    expect(status).toBe(200);
    expect(body.profile.checkedAt).toBeNull();
    expect(body.profile.entries.every((e) => e.opportunities === 0)).toBe(true);
    expect(storage.files.size).toBe(0);
  });

  it("comes from the records when the derived file is broken or rebuilt", async () => {
    const { storage, call, stored } = setup();
    await call(postJson("/grammar/analyse", TEXT));
    const before = await call<GrammarResponse>(grammar());
    storage.put(GRAMMAR, "{ broken");
    expect(await call(grammar())).toEqual(before);
    storage.put(grammarPath("2026-12-22"), "not a record\n");
    expect(await call(postJson("/grammar/rebuild", {}))).toEqual(before);
    expect(stored().days["2026-12-23"]).toEqual(ITEMS);
  });

  it("needs the owner's sign-in and the data repo", async () => {
    expect((await handle(get("/grammar"), setup().deps)).status).toBe(403);
    expect((await handle(grammar(), baseDeps)).status).toBe(503);
  });
});
