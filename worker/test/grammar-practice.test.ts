import { describe, expect, it } from "vitest";
import {
  checkQuestions,
  type CheckAnswer,
  type GrammarAnswerResponse,
  type GrammarExercise,
  type GrammarItemsResponse,
  type GrammarPracticeResponse,
  type GrammarQuestionsResponse,
  type GrammarTargetCheckResponse,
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

type SpokenOrWritten = "recognise" | "correct" | "say";

function setup(answers: unknown[] = []) {
  let now = NOW;
  const storage = new MemoryStorage();
  const llm = fakeLlm(answers);
  const deps: Deps = {
    ...baseDeps,
    llm,
    data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => now }),
    now: () => now,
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
  return { storage, llm, deps, call, check, setNow: (date: string) => (now = new Date(date)) };
}
const items = (rung = "recognise") => postJson("/grammar/items", { code: "GR1", rung });
type Setup = ReturnType<typeof setup>;

async function exercisesFor(rung: SpokenOrWritten): Promise<GrammarExercise[]> {
  const { call } = setup([{ items: rung === "recognise" ? choices(10) : corrections(6) }]);
  return (await call<GrammarItemsResponse>(items(rung))).body.exercises;
}
async function practise({ call }: Setup, id: string, rung: SpokenOrWritten, wrong = 0) {
  const answers = (await exercisesFor(rung)).map((exercise, i) => ({ exercise, answer: i < wrong ? "" : exercise.answer, judged: null }));
  return call<GrammarPracticeResponse & { error?: string }>(postJson("/grammar/practice", { id, code: "GR1", rung, answers }));
}
/** Answers in free speech: analysed first, then counted as a session. Each place for GR1 is one sentence. */
async function speakFreely(s: Setup, id: string, right: number, wrong: number) {
  const good = Array.from({ length: right }, (_, i) => `I called client ${i} yesterday.`);
  const bad = Array.from({ length: wrong }, (_, i) => `I have called team ${i} yesterday.`);
  s.deps.llm = fakeLlm([{ items: [{ code: "GR1", errors: bad.map((b) => ({ words: b.slice(0, -1), sentence: b, corrected: b.replace("have called", "called") })), correct: good.map((g) => g.slice(0, -1)) }] }]);
  const lines = [{ speaker: "partner", text: "What did you do?" }, { speaker: "learner", text: [...good, ...bad].join(" ") }];
  expect((await s.call(postJson("/grammar/analyse", { id, source: "practice", lines }))).status).toBe(201);
  return s.call<GrammarPracticeResponse>(postJson("/grammar/practice", { id, code: "GR1", rung: "use" }));
}
/** GR1 on the last rung, GR7 active, GR16 next in the profile. */
async function onLastRung() {
  const s = setup();
  await s.check("GR1", "GR7", "GR16");
  for (const rung of ["recognise", "correct", "say"] as const) for (const i of [1, 2]) await practise(s, `${rung}-000${i}`, rung);
  return s;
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

  it("is 400 for an unknown rung, 502 when Claude fails, 503 without the key", async () => {
    const { llm, deps, call } = setup([new LlmError("unavailable", "529")]);
    expect((await call(items("sing"))).status).toBe(400);
    expect((await call(postJson("/grammar/items", { code: "GR99", rung: "recognise" }))).status).toBe(400);
    expect(llm.requests).toHaveLength(0);
    expect((await call(items())).status).toBe(502);
    expect((await handle(items(), { ...deps, llm: null })).status).toBe(503);
  });

  it("asks for sentences that can be heard on the spoken rung", async () => {
    const { llm, call } = setup([{ items: corrections(6) }]);
    const { body } = await call<GrammarItemsResponse>(items("say"));
    expect(body.exercises).toHaveLength(6);
    const [spoken] = content.grammarItemsPrompt.spoken;
    expect(llm.requests[0]!.prompt).toContain(spoken);
    const written = setup([{ items: corrections(6) }]);
    await written.call(items("correct"));
    expect(written.llm.requests[0]!.prompt).not.toContain(spoken);
  });

  it("answers with questions on the last rung, asking once more for what is missing", async () => {
    const question = (prompt: string) => ({ pattern: "tense-prompt", prompt });
    const { llm, call } = setup([{ items: [question("What have you done this week?"), { pattern: "tense-correct", prompt: "No." }] }, { items: [question("What did you do last year?"), question("And before?")] }]);
    const { status, body } = await call<GrammarQuestionsResponse>(items("use"));
    expect(status).toBe(201);
    expect(body.questions.map((q) => q.prompt)).toEqual(["What have you done this week?", "What did you do last year?"]);
    expect(llm.requests.map((r) => r.purpose)).toEqual(["grammar", "grammar"]);
    expect(llm.requests[0]!.prompt).toContain("tense-prompt");
    expect((await setup([{ items: [] }]).call(items("use"))).status).toBe(502);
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

  it("tells Haiku when the answer is a transcript", async () => {
    const [exercise] = await exercisesFor("say");
    const { llm, call } = setup([{ correct: true, feedback: "" }]);
    const ask = (more: object) => call(postJson("/grammar/answer", { code: "GR1", exercise, answer: "I called the client yesterday", ...more }));
    expect((await ask({ spoken: true })).status).toBe(201);
    expect((await ask({})).status).toBe(201);
    expect((await ask({ spoken: "yes" })).status).toBe(400);
    const [hint] = content.grammarAnswerPrompt.spoken;
    expect(llm.requests.map((r) => r.prompt.includes(hint!))).toEqual([true, false]);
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

  it("climb through the written rungs", async () => {
    const s = setup();
    await s.check("GR1", "GR7", "GR16");
    expect((await practise(s, "session-01", "recognise", 3)).body).toMatchObject({ session: { correct: 7, passed: false }, promotion: null });
    expect((await practise(s, "session-02", "recognise", 2)).body.session!.passed).toBe(true);
    expect((await practise(s, "session-03", "recognise")).body.promotion).toEqual({ code: "GR1", from: "recognise", to: "correct" });
    // Picking from options says nothing about the Learner's own English.
    expect(JSON.parse(s.storage.files.get(GRAMMAR)!.content).days["2026-12-23"].GR1.opportunities).toBe(5);

    expect((await practise(s, "session-04", "correct", 1)).body.session!.passed).toBe(true);
    const last = await practise(s, "session-05", "correct");
    expect(last.status).toBe(201);
    expect(last.body.promotion).toEqual({ code: "GR1", from: "correct", to: "say" });
    expect(last.body.targets.map((t) => [t.code, t.waiting])).toEqual([["GR1", false], ["GR7", false]]);
    expect((JSON.parse(s.storage.files.get(GRAMMAR)!.content) as LearnerGrammar).days["2026-12-23"]!.GR1).toMatchObject({ errors: 6, opportunities: 17 });
    expect(s.storage.files.get(grammarPath("2026-12-23"))!.content).toContain('"source":"writing"');
  });

  it("say sentences without changing the Grammar Profile, then use the form in free speech and make room for the next error", async () => {
    const s = setup();
    await s.check("GR1", "GR7", "GR16");
    for (const rung of ["recognise", "correct"] as const) for (const i of [1, 2]) await practise(s, `${rung}-000${i}`, rung);
    const profile = s.storage.files.get(GRAMMAR)!.content;
    await practise(s, "say-0001", "say", 1);
    expect((await practise(s, "say-0002", "say")).body.promotion).toEqual({ code: "GR1", from: "say", to: "use" });
    expect(s.storage.files.get(GRAMMAR)!.content).toBe(profile);

    expect((await speakFreely(s, "use-0001", 4, 1)).body).toMatchObject({ session: { correct: 4, total: 5, passed: true }, promotion: null });
    expect(JSON.parse(s.storage.files.get(GRAMMAR)!.content).days["2026-12-23"].GR1.opportunities).toBe(22);
    const last = await speakFreely(s, "use-0002", 3, 0);
    expect(last).toMatchObject({ status: 201, body: { promotion: { code: "GR1", from: "use", to: "consolidating" } } });
    expect(last.body.targets.map((t) => t.code)).toEqual(["GR7", "GR16"]);
    // Sent again after a lost answer.
    const again = await s.call<GrammarPracticeResponse>(postJson("/grammar/practice", { id: "use-0002", code: "GR1", rung: "use" }));
    expect(again).toMatchObject({ status: 200, body: { session: { correct: 3 }, promotion: { to: "consolidating" } } });
    const { body } = await s.call<GrammarResponse>(get("/grammar", asOwner()));
    expect(body.parked).toMatchObject({ consolidating: [{ code: "GR1", nextCheckOn: "2026-12-30" }], due: [] });
    expect(body.start).toEqual({ kind: "practice", code: "GR7" });
    expect(body.trend.items.map((i) => i.code)).toContain("GR1");
  });

  it("do not count free speech with too few chances, or not analysed", async () => {
    const s = await onLastRung();
    expect(await speakFreely(s, "use-0001", 2, 0)).toMatchObject({ status: 200, body: { session: null, promotion: null } });
    expect((await s.call<GrammarResponse>(get("/grammar", asOwner()))).body.targets[0]).toMatchObject({ rung: "use", passedInARow: 0, last: null });
    expect(await s.call(postJson("/grammar/practice", { id: "use-0009", code: "GR1", rung: "use" }))).toEqual({ status: 409, body: { error: "not_analysed" } });
  });

  it("find free speech analysed just before midnight", async () => {
    const s = await onLastRung();
    s.setNow("2026-12-23T23:59:50.000Z");
    await speakFreely(s, "use-0001", 2, 0);
    s.setNow("2026-12-24T00:00:10.000Z");
    expect((await s.call(postJson("/grammar/practice", { id: "use-0001", code: "GR1", rung: "use" }))).status).toBe(200);
  });

  it("are checked a week after the ladder, once", async () => {
    const s = await onLastRung();
    await speakFreely(s, "use-0001", 5, 0);
    await speakFreely(s, "use-0002", 5, 0);
    const answers = (await exercisesFor("say")).slice(0, 5).map((exercise, i) => ({ exercise, answer: i < 2 ? "" : exercise.answer, judged: null }));
    const send = (id: string) => s.call<GrammarTargetCheckResponse & { error?: string }>(postJson("/grammar/target-checks", { id, code: "GR1", answers }));
    expect(await send("check-0001")).toEqual({ status: 409, body: { error: "not_due" } });
    s.setNow("2026-12-30T09:00:00.000Z");
    expect((await s.call<GrammarResponse>(get("/grammar", asOwner()))).body.start).toMatchObject({ kind: "check", check: { code: "GR1" } });
    const failed = await send("check-0002");
    expect(failed).toMatchObject({ status: 201, body: { check: { score: 60, passed: false, to: "active" } } });
    // Both places are taken, so it waits for one.
    expect(failed.body.targets.map((t) => [t.code, t.waiting])).toEqual([["GR7", false], ["GR16", false], ["GR1", true]]);
    expect(await send("check-0002")).toEqual({ status: 200, body: failed.body });
    expect((await send("check-0003")).status).toBe(409);
    expect((await s.call(postJson("/grammar/target-checks", { id: "check-0004", code: "GR1", answers: [] }))).status).toBe(400);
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
