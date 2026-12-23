import { describe, expect, it } from "vitest";
import {
  checkQuestions,
  type CheckAnswer,
  type GrammarAnswerResponse,
  type GrammarExercise,
  type GrammarItemsResponse,
  type GrammarPracticeResponse,
  type GrammarResponse,
  type LearnerGrammar,
  type RangeResponse,
} from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { createDataStore, GRAMMAR, GRAMMAR_TARGETS, grammarPath } from "../src/data-store";
import { dailyLimit, DEFAULT_DAILY_LIMIT } from "../src/limits";
import { LlmError } from "../src/llm";
import { asOwner, baseDeps, catalogue, config, content, fakeLlm, get, MemoryStorage, postJson } from "./helpers";

const NOW = new Date("2026-12-23T09:00:00.000Z");
const WHY = "„Yesterday” to zakończony czas, więc potrzebny jest past simple.";
const choices = (count: number, from = 0) =>
  Array.from({ length: count }, (_, i) => ({ pattern: "tense-choice", prompt: `Team ${from + i} ___ the ticket yesterday.`, cue: "", options: ["has closed", "closed"], answer: "closed", accept: [], why: WHY }));
const corrections = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ pattern: "tense-correct", prompt: `I have called client ${i} yesterday.`, cue: "", options: [], answer: `I called client ${i} yesterday.`, accept: [], why: WHY }));
/** Does not match its pattern: the answer is not one of the options. */
const broken = { ...choices(1, 100)[0]!, answer: "was closing" };

function setup(answers: unknown[] = []) {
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
  /** Takes the Grammar Check with every answer about these items wrong. */
  const check = (...wrong: string[]) => {
    const taken: CheckAnswer[] = [];
    for (let next; (next = checkQuestions(content.grammarCheck(), content.grammar, taken)[0]); ) taken.push({ question: next.id, answer: wrong.includes(next.code) ? "" : next.answer });
    return call<GrammarResponse>(postJson("/grammar/check", { id: "check-001", answers: taken }));
  };
  return { storage, llm, deps, call, check };
}
const items = (rung = "recognise") => postJson("/grammar/items", { code: "GR1", rung });
type Setup = ReturnType<typeof setup>;

async function exercisesFor(rung: "recognise" | "correct"): Promise<GrammarExercise[]> {
  const { call } = setup([{ items: rung === "recognise" ? choices(10) : corrections(6) }]);
  return (await call<GrammarItemsResponse>(items(rung))).body.exercises;
}
async function practise({ call }: Setup, id: string, rung: "recognise" | "correct", wrong = 0) {
  const answers = (await exercisesFor(rung)).map((exercise, i) => ({ exercise, answer: i < wrong ? "" : exercise.answer, judged: null }));
  return call<GrammarPracticeResponse & { error?: string }>(postJson("/grammar/practice", { id, code: "GR1", rung, answers }));
}

describe("POST /grammar/items", () => {
  it("answers with exercises made from the rung's patterns", async () => {
    const { llm, call } = setup([{ items: choices(14) }]);
    const { status, body } = await call<GrammarItemsResponse>(items());
    expect(status).toBe(201);
    expect(body.exercises).toHaveLength(10);
    expect(body.exercises[0]).toEqual({ pattern: "tense-choice", kind: "choice", instruction: "Pick the form that fits.", prompt: "Team 0 ___ the ticket yesterday.", options: ["closed", "has closed"], answer: "closed", why: WHY });
    expect(llm.requests).toHaveLength(1);
    const [request] = llm.requests;
    expect(request!.purpose).toBe("grammar");
    expect(request!.prompt).toContain("tense-choice");
    expect(request!.prompt).not.toContain("tense-correct");
    expect(request!.prompt).toContain("How many exercises: 14");
  });

  it("rejects items that do not match the pattern and asks once more for what is missing", async () => {
    const { llm, call } = setup([{ items: [...choices(6), broken, broken] }, { items: [...choices(2), broken, ...choices(4, 6)] }]);
    const { body } = await call<GrammarItemsResponse>(items());
    expect(body.exercises.map((e) => e.prompt)).toEqual(choices(10).map((e) => e.prompt));
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[1]!.prompt).toContain("How many exercises: 8");
    expect(llm.requests[1]!.prompt).toContain("Written already, do not repeat: Team 0");
  });

  it("makes do with 5, and is 502 with fewer", async () => {
    expect((await setup([{ items: choices(5) }]).call<GrammarItemsResponse>(items())).body.exercises).toHaveLength(5);
    const { llm, call } = setup([{ items: [...choices(4), broken] }]);
    expect(await call(items())).toEqual({ status: 502, body: { error: "llm_unavailable" } });
    expect(llm.requests).toHaveLength(2);
  });

  it("is 400 for a rung without exercises, 502 when Claude fails, 503 without the key", async () => {
    const { llm, deps, call } = setup([new LlmError("unavailable", "529")]);
    expect((await call(items("say"))).status).toBe(400);
    expect((await call(postJson("/grammar/items", { code: "GR99", rung: "recognise" }))).status).toBe(400);
    expect(llm.requests).toHaveLength(0);
    expect((await call(items())).status).toBe(502);
    expect((await handle(items(), { ...deps, llm: null })).status).toBe(503);
  });

  it("has its own daily limit, as has judging", () => {
    for (const path of ["items", "answer"]) expect(dailyLimit(`POST /grammar/${path}`)).toBeLessThan(DEFAULT_DAILY_LIMIT);
  });
});

describe("POST /grammar/answer", () => {
  it("has Haiku judge an answer that is not one of the expected ones", async () => {
    const [exercise] = await exercisesFor("correct");
    const verdict = { correct: false, feedback: "„Call” to czas teraźniejszy; po „yesterday” potrzebne jest „called”." };
    const { llm, call } = setup([verdict]);
    const ask = (answer: string) => call<GrammarAnswerResponse>(postJson("/grammar/answer", { code: "GR1", exercise, answer }));
    expect(await ask("I call client 0 yesterday.")).toEqual({ status: 201, body: { verdict } });
    expect(llm.requests[0]!.purpose).toBe("grammar");
    expect(llm.requests[0]!.prompt).toContain('The learner\'s answer: "I call client 0 yesterday."');
    // The exercise settles this one itself.
    expect((await ask("I called client 0 yesterday")).status).toBe(400);
    expect(llm.requests).toHaveLength(1);
  });

  it("is 502 for a wrong answer without a reason", async () => {
    const [exercise] = await exercisesFor("correct");
    const { call } = setup([{ correct: false, feedback: " " }]);
    expect((await call(postJson("/grammar/answer", { code: "GR1", exercise, answer: "I call him." }))).status).toBe(502);
  });
});

describe("Grammar Targets", () => {
  it("are picked from the first Grammar Profile and stored once", async () => {
    const { storage, call, check } = setup();
    const { body } = await check("GR1", "GR7", "GR16");
    expect(body.targets.map((t) => [t.code, t.rung, t.isNew])).toEqual([["GR1", "recognise", true], ["GR7", "recognise", true]]);
    const { sha } = storage.files.get(GRAMMAR_TARGETS)!;
    expect((await call<GrammarResponse>(get("/grammar", asOwner()))).body).toEqual(body);
    expect(storage.files.get(GRAMMAR_TARGETS)!.sha).toBe(sha);
  });

  it("climb through both written rungs and make room for the next error", async () => {
    const s = setup();
    await s.check("GR1", "GR7", "GR16");
    expect((await practise(s, "session-01", "recognise", 3)).body).toMatchObject({ session: { correct: 7, passed: false }, promotion: null });
    expect((await practise(s, "session-02", "recognise", 2)).body.session.passed).toBe(true);
    expect((await practise(s, "session-03", "recognise")).body.promotion).toEqual({ code: "GR1", from: "recognise", to: "correct" });
    // Picking from options says nothing about the Learner's own English.
    expect(JSON.parse(s.storage.files.get(GRAMMAR)!.content).days["2026-12-23"].GR1.opportunities).toBe(5);

    expect((await practise(s, "session-04", "correct", 1)).body.session.passed).toBe(true);
    const last = await practise(s, "session-05", "correct");
    expect(last.status).toBe(201);
    expect(last.body.promotion).toEqual({ code: "GR1", from: "correct", to: "say" });
    expect(last.body.targets.map((t) => [t.code, t.waiting])).toEqual([["GR7", false], ["GR16", false], ["GR1", true]]);
    expect((JSON.parse(s.storage.files.get(GRAMMAR)!.content) as LearnerGrammar).days["2026-12-23"]!.GR1).toMatchObject({ errors: 6, opportunities: 17 });
    expect(s.storage.files.get(grammarPath("2026-12-23"))!.content).toContain('"source":"writing"');
  });

  it("count a session once, also when storing it failed half-way", async () => {
    const s = setup();
    await s.check("GR1");
    await practise(s, "session-01", "recognise");
    await practise(s, "session-02", "recognise");
    s.storage.beforeWrite = (path) => {
      if (path === GRAMMAR_TARGETS) throw new Error("GitHub is down");
    };
    expect((await practise(s, "session-03", "correct")).status).toBe(502);
    s.storage.beforeWrite = undefined;
    expect((await practise(s, "session-03", "correct")).status).toBe(201);
    const again = await practise(s, "session-03", "correct");
    expect(again).toMatchObject({ status: 200, body: { session: { correct: 6 }, targets: [{ passedInARow: 1 }] } });
    expect((JSON.parse(s.storage.files.get(GRAMMAR)!.content) as LearnerGrammar).days["2026-12-23"]!.GR1!.opportunities).toBe(11);
  });

  it("refuse a session of an item or rung not being practised, and a bad one", async () => {
    const s = setup();
    expect((await practise(s, "session-01", "recognise")).status).toBe(409);
    await s.check("GR1");
    expect((await practise(s, "session-01", "correct")).status).toBe(409);
    expect((await s.call(postJson("/grammar/practice", { id: "session-01", code: "GR1", rung: "recognise", answers: [] }))).status).toBe(400);
  });

  it("are never replaced when the file does not read", async () => {
    const s = setup();
    s.storage.put(GRAMMAR_TARGETS, "{ broken");
    expect((await s.call(get("/grammar", asOwner()))).status).toBe(502);
    expect(s.storage.files.get(GRAMMAR_TARGETS)!.content).toBe("{ broken");
  });

  it("keep a Focus Item on the same form waiting", async () => {
    const linked = content.range.items.find((i) => i.grammarCode)!;
    // Only this item and one without a link, so the pick is certain.
    const range = { ...content.range, items: [linked, content.range.items.find((i) => i.kind === linked.kind && !i.grammarCode)!] };
    const codes = async (target?: string) => {
      const s = setup();
      if (target) await s.check(target);
      const res = await handle(get("/range", asOwner()), { ...s.deps, content: { ...content, range } });
      return ((await res.json()) as RangeResponse).range.focus.map((f) => f.item.code);
    };
    expect(await codes()).toContain(linked.code);
    expect(await codes(linked.grammarCode)).toEqual([range.items[1]!.code]);
  });
});
