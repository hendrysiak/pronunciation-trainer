import { describe, expect, it } from "vitest";
import {
  AUDIT_SKILLS,
  emptyReading,
  emptyState,
  SPEAKING_TASKS,
  type AuditResponse,
  type AuditsResponse,
  type AuditView,
  type DiagnosisResponse,
  type LearnerGrammarTargets,
  type LearnerState,
  type ProbeSkill,
  type SettingsResponse,
} from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { AUDIT_INDEX, auditPath, createDataStore, GRAMMAR_TARGETS, grammarPath } from "../src/data-store";
import { LlmError, type JsonRequest, type Llm } from "../src/llm";
import { asOwner, baseDeps, catalogue, config, content, get, MemoryStorage, postJson } from "./helpers";

const START = "2026-12-23T09:00:00.000Z";
const hard = catalogue.items.filter((i) => i.measure === "hard").map((i) => i.code);
const [practised, untouched, chosen] = hard as [string, string, string];
const grammarCode = content.grammar.items[0]!.code;
const { items, check, speaking, writing, report } = content.auditPrompts;

const judgement = (level: string) => ({ quotes: ["we moved to a queue"], comment: "Mówisz jasno.", level });
const said = [
  { speaker: "partner", text: "Go ahead." },
  { speaker: "learner", text: `First we moved to a queue. ${"It works much better now than it did before. ".repeat(8)}` },
];
const talk = (kind: string) => ({ kind, lines: said, pace: { words: 78, seconds: 40, wordsPerMinute: 117, pauses: 3, pauseSeconds: 2.4 }, scores: { pronunciation: 90, accuracy: 80, prosody: 70 } });
const email = { text: `Dear Ms Parker, I send you some informations about the delay. ${"The feature needs one more week because the tests found a problem. ".repeat(6)}` };

/** Answers as each of the five prompts; the right option always sorts second. */
function claude(answers: { drop?: boolean; report?: unknown; fail?: () => boolean } = {}): Llm & { requests: JsonRequest[] } {
  const requests: JsonRequest[] = [];
  let set = 0;
  return {
    requests,
    async json(request) {
      requests.push(request);
      if (answers.fail?.()) throw new LlmError("unavailable", "529");
      const criteria = (...names: string[]) => Object.fromEntries(names.map((n) => [n, judgement("B2")]));
      switch (request.system) {
        case items.system: {
          set++;
          const count = Number(/How many items: (\d+)/.exec(request.prompt)![1]);
          const withText = request.prompt.includes("The topic:");
          const one = (_: unknown, i: number) => ({
            question: withText ? `Question ${set}-${i}?` : `Sentence ${set}-${i} ___ here.`,
            options: ["d no", "b yes", "c no", "a no"],
            answer: "b yes",
            why: "Tak jest.",
            ...(withText ? { evidence: "the proof is here" } : {}),
            ...(request.prompt.includes("The skill: grammar") ? { code: grammarCode } : {}),
          });
          return { ...(withText ? { title: `Text ${set}`, text: "Well, the proof is here, as I said." } : {}), items: Array.from({ length: count }, one) };
        }
        case check.system: {
          const count = request.prompt.match(/^Item \d+:/gm)!.length;
          return { items: Array.from({ length: count }, (_, i) => ({ question: i + 1, right: answers.drop ? [1, 2] : [2] })) };
        }
        case speaking.system:
          return criteria("fluency", "vocabulary", "grammar", "interaction");
        case writing.system:
          return { ...criteria("content", "communication", "organisation", "language"), corrections: [{ wrong: "informations", right: "information", why: "Niepoliczalne." }] };
        case report.system:
          return (
            answers.report ?? {
              summary: "Jesteś na poziomie B2.",
              skills: Object.fromEntries(AUDIT_SKILLS.map((s) => [s, { comment: "Poziom B2.", suggestion: "Czytaj więcej." }])),
              phonology: "W przybliżeniu C1.",
              effectiveness: "Jeszcze za wcześnie.",
              targets: [{ code: chosen, reason: "Najczęstszy błąd." }],
              grammarTargets: [{ code: grammarCode, reason: "Częsty błąd." }],
              thresholds: [],
            }
          );
        default:
          throw new Error(`no answer for ${request.system}`);
      }
    },
  };
}

/** A state with two active Targets, one of them practised, and errors that make a third the most frequent one. */
function state(completedDiagnosis: string | null): LearnerState {
  const target = { rung: "reading-aloud" as const, since: START, demoted: false, sessions: [] };
  const counts = (errors: number) => ({ errors, opportunities: 20, examples: [] });
  return {
    ...emptyState(config.learnerId, catalogue),
    days: { "2026-12-22": { attempts: 3, audioSeconds: 60, lastAt: "2026-12-22T09:00:00.000Z", items: { [practised]: counts(5), [untouched]: counts(3), [chosen]: counts(15) } } },
    targets: { active: [{ ...target, code: practised, practised: 4 }, { ...target, code: untouched, practised: 0 }], demoted: [], consolidating: [], mastered: [], checks: [] },
    diagnoses: completedDiagnosis === null ? [] : [{ id: "diagnosis-1", createdAt: completedDiagnosis, completedAt: completedDiagnosis, passageVersion: 1, recording: null, whisper: null, answers: null, results: { items: {}, fresh: {} } }],
  };
}

function setup({ diagnosis = "2026-12-23T09:30:00.000Z" as string | null, llm = claude() } = {}) {
  const storage = new MemoryStorage();
  storage.put("state.json", JSON.stringify(state(diagnosis)));
  let at = START;
  let ids = 0;
  const clock = () => new Date(at);
  const deps: Deps = { ...baseDeps, llm, data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: clock }), now: clock, newId: () => `audit-${++ids}` };
  const send = async <T = AuditResponse>(path: string, body?: unknown) => {
    const res = await handle(body === undefined ? get(path, asOwner()) : postJson(path, body), deps);
    return { status: res.status, body: (await res.json()) as T };
  };
  const stored = <T>(path: string) => JSON.parse(storage.files.get(path)!.content) as T;
  return { storage, llm, send, stored, deps, on: (time: string) => (at = time) };
}

type Setup = ReturnType<typeof setup>;

async function partA({ send, on }: Setup): Promise<AuditView> {
  await send("/audits", {});
  on("2026-12-23T10:00:00.000Z");
  let view!: AuditView;
  for (const kind of SPEAKING_TASKS) view = (await send("/audits/audit-1/speaking", talk(kind))).body.audit;
  return view;
}

/** Asks and answers sets until the probe ends: B2 right, everything above wrong. */
async function probe({ send }: Setup, skill: ProbeSkill): Promise<AuditView> {
  for (let stage = 0; ; stage++) {
    const asked = await send("/audits/audit-1/probes", { skill, stage });
    expect(asked.status).toBe(201);
    const set = asked.body.audit.probes[skill].stages[stage]!;
    const right = set.level === "B1" || set.level === "B2";
    const { body } = await send("/audits/audit-1/answers", { skill, stage, answers: set.items.map(() => (right ? 1 : null)) });
    if (body.audit.probes[skill].done) return body.audit;
  }
}

async function everyPart(on: Setup): Promise<void> {
  await partA(on);
  for (const skill of ["listening", "reading", "grammar", "vocabulary"] as const) await probe(on, skill);
  expect((await on.send("/audits/audit-1/writing", email)).status).toBe(201);
}

describe("starting an audit", () => {
  it("is due from the beginning, starts one and goes on with it", async () => {
    const { send, on, storage } = setup();
    expect(await send<AuditsResponse>("/audit")).toEqual({ status: 200, body: { current: null, last: null, next: { dueOn: "2026-12-23", due: true }, external: [], efSetDue: "first" } });
    expect(storage.files.has(AUDIT_INDEX)).toBe(false);

    const started = await send("/audits", {});
    expect(started).toMatchObject({ status: 201, body: { audit: { id: "audit-1", expired: false, diagnosisDone: false, parts: { A: { done: false, open: true }, B: { open: false }, C: { open: false } } } } });
    on("2026-12-29T09:00:00.000Z");
    expect(await send("/audits", {})).toMatchObject({ status: 200, body: { audit: { id: "audit-1" } } });
    // The week is over: a new one, with other tasks.
    on("2026-12-30T09:00:00.000Z");
    expect((await send<AuditsResponse>("/audit")).body.current).toMatchObject({ id: "audit-1", expired: true });
    const next = await send("/audits", {});
    expect(next).toMatchObject({ status: 201, body: { audit: { id: "audit-2" } } });
    expect(next.body.audit.tasks.writing.id).not.toBe(started.body.audit.tasks.writing.id);
  });

  it("is only for the owner", async () => {
    expect((await handle(get("/audit"), baseDeps)).status).toBe(403);
    expect((await handle(get("/audit", asOwner()), baseDeps)).status).toBe(503);
  });

  it("asks a diagnosis for every word of the Word List", async () => {
    const { send } = setup();
    const words = content.wordList.words.filter((w) => !w.reviewOnly).length;
    const all = await send<DiagnosisResponse>("/diagnoses?words=all", {});
    expect(all.body.diagnosis.plan.wordGroups.flat()).toHaveLength(words);
    const other = await setup().send<DiagnosisResponse>("/diagnoses", {});
    expect(other.body.diagnosis.plan.wordGroups.flat().length).toBeLessThan(words);
  });
});

describe("Part A", () => {
  it("links the diagnosis completed after the start and scores each speaking task once", async () => {
    const on = setup();
    const view = await partA(on);
    expect(view).toMatchObject({ diagnosisDone: true, parts: { A: { done: true }, B: { open: true }, C: { open: true } } });
    expect(view.speaking.presentation).toMatchObject({
      taskId: "presentation-improvement",
      criteria: { fluency: { level: "B2", comment: "Mówisz jasno.", quotes: ["we moved to a queue"] } },
      pronunciation: { overall: "C1", articulation: "B2", prosody: "B1" },
      promptVersion: 1,
      rubricVersion: 1,
      model: "claude-sonnet-5-5",
    });
    expect(on.llm.requests).toHaveLength(3);
    expect(on.llm.requests[0]).toMatchObject({ purpose: "audit", effort: "medium" });
    expect(on.llm.requests[0]!.prompt).toContain("117 words a minute");
    // Sent again after a lost answer: no second call, the same result.
    expect((await on.send("/audits/audit-1/speaking", talk("discussion"))).body.audit).toEqual(view);
    expect(on.llm.requests).toHaveLength(3);
  });

  it("cannot be skipped in favour of B or C", async () => {
    const on = setup({ diagnosis: null });
    await on.send("/audits", {});
    for (const [path, body] of [["probes", { skill: "reading", stage: 0 }], ["writing", email]] as const) {
      expect(await on.send(`/audits/audit-1/${path}`, body)).toMatchObject({ status: 409, body: { error: "audit_conflict" } });
    }
    // The talks alone are not enough: the diagnosis is missing.
    for (const kind of SPEAKING_TASKS) await on.send("/audits/audit-1/speaking", talk(kind));
    expect(await on.send("/audits/audit-1/probes", { skill: "reading", stage: 0 })).toMatchObject({ status: 409, body: { details: "part B opens when part A is done" } });
    expect(await on.send("/audits/audit-1/report", {})).toMatchObject({ status: 409 });
  });

  it("closes with the week", async () => {
    const on = setup();
    await on.send("/audits", {});
    on.on("2026-12-30T09:00:00.000Z");
    expect(await on.send("/audits/audit-1/speaking", talk("discussion"))).toMatchObject({ status: 409, body: { details: "the week of this audit is over" } });
    expect(on.llm.requests).toHaveLength(0);
  });

  it("refuses a talk that is too short, and stores nothing when Claude fails", async () => {
    const on = setup({ llm: claude({ fail: () => true }) });
    await on.send("/audits", {});
    expect(await on.send("/audits/audit-1/speaking", { ...talk("discussion"), lines: [said[0], { speaker: "learner", text: "I agree." }] })).toMatchObject({ status: 400, body: { error: "invalid_task" } });
    expect(await on.send("/audits/audit-1/speaking", talk("discussion"))).toMatchObject({ status: 502, body: { error: "llm_unavailable" } });
    expect(on.stored<{ speaking: unknown[] }>(auditPath("audit-1")).speaking).toEqual([]);
    expect(await on.send("/audits/audit-9/speaking", talk("discussion"))).toMatchObject({ status: 404 });
  });
});

describe("the probes", () => {
  it("starts at B2, moves with the answers and stores questions, answers and the level", async () => {
    const on = setup();
    await partA(on);
    const asked = await on.send("/audits/audit-1/probes", { skill: "listening", stage: 0 });
    expect(asked.body.audit.probes.listening).toMatchObject({ hasNext: false, stages: [{ level: "B2", title: "Text 1", answers: null }] });
    expect(JSON.stringify(asked.body.audit.probes)).not.toContain("Tak jest.");
    expect(Object.keys(asked.body.audit.probes.listening.stages[0]!.items[0]!)).toEqual(["question", "options"]);
    // Asked again: the same set, no new call.
    const calls = on.llm.requests.length;
    expect((await on.send("/audits/audit-1/probes", { skill: "listening", stage: 0 })).body).toEqual(asked.body);
    expect(on.llm.requests).toHaveLength(calls);
    expect(await on.send("/audits/audit-1/probes", { skill: "listening", stage: 1 })).toMatchObject({ status: 409 });

    const view = await probe(on, "listening");
    expect(view.probes.listening.stages.map((s) => s.level)).toEqual(["B2", "C1", "B2"]);
    expect(view.probes.listening).toMatchObject({ done: true, estimate: { level: "B2", confidence: "high" } });
    const { probes } = on.stored<{ probes: { listening: unknown[] } }>(auditPath("audit-1"));
    expect(probes.listening[0]).toMatchObject({ answers: [1, 1, 1, 1], promptVersion: 1, model: "claude-haiku-5-5", items: expect.arrayContaining([expect.objectContaining({ answer: 1, evidence: "the proof is here" })]) });
  });

  it("does not use questions that the second look finds unfair", async () => {
    const on = setup({ llm: claude({ drop: true }) });
    await partA(on);
    expect(await on.send("/audits/audit-1/probes", { skill: "vocabulary", stage: 0 })).toMatchObject({ status: 502, body: { error: "llm_unavailable" } });
    // Written twice, checked twice.
    expect(on.llm.requests.slice(3).map((r) => r.system)).toEqual([items.system, check.system, items.system, check.system]);
    const checking = on.llm.requests.at(-1)!.prompt;
    expect(checking).toContain("  2. b yes");
    expect(checking).not.toContain("Tak jest.");
  });

  it("refuses answers that do not fit the questions", async () => {
    const on = setup();
    await partA(on);
    await on.send("/audits/audit-1/probes", { skill: "reading", stage: 0 });
    expect(await on.send("/audits/audit-1/answers", { skill: "reading", stage: 0, answers: [1] })).toMatchObject({ status: 400, body: { error: "invalid_answers" } });
    expect(await on.send("/audits/audit-1/answers", { skill: "reading", stage: 1, answers: [1] })).toMatchObject({ status: 409 });
    expect(await on.send("/audits/audit-1/answers", { skill: "singing", stage: 0, answers: [1] })).toMatchObject({ status: 400 });
  });

  it("puts the grammar answers into the Grammar Profile once", async () => {
    const on = setup();
    await partA(on);
    const view = await probe(on, "grammar");
    const last = view.probes.grammar.stages.length - 1;
    await on.send("/audits/audit-1/answers", { skill: "grammar", stage: last, answers: view.probes.grammar.stages[last]!.answers });
    const lines = on.storage.files.get(grammarPath("2026-12-23"))!.content.trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ id: "audit-1-grammar", source: "audit", items: { [grammarCode]: { errors: 6, opportunities: 18 } } });
    // The Grammar Check stays to be taken.
    expect(on.stored<{ checkedAt: unknown }>("grammar.json").checkedAt).toBeNull();
  });
});

describe("the report", () => {
  it("stores the levels and puts its Targets into the queue", async () => {
    const on = setup();
    await everyPart(on);
    const { status, body } = await on.send("/audits/audit-1/report", {});
    expect(status).toBe(201);
    expect(body.audit.report).toMatchObject({
      promptVersion: 1,
      model: "claude-sonnet-5-5",
      levels: { speaking: { level: "B2" }, pronunciation: { level: "C1" }, listening: { level: "B2" }, reading: { level: "B2" }, grammar: { level: "B2" }, vocabulary: { level: "B2" }, writing: { level: "B2", confidence: "medium" } },
      phonology: { overall: { level: "C1" }, articulation: { level: "B2" }, prosody: { level: "B1", confidence: "low" } },
      effectiveness: { verdict: "too-early" },
      reading: null,
      text: { summary: "Jesteś na poziomie B2.", targets: [{ code: chosen }, { code: untouched }], grammarTargets: [{ code: grammarCode }], thresholds: [] },
    });
    // The practised Target keeps its place.
    expect(on.stored<LearnerState>("state.json").targets.active.map((t) => t.code)).toEqual(expect.arrayContaining([practised, chosen, untouched]));
    expect(on.stored<LearnerGrammarTargets>(GRAMMAR_TARGETS).active.map((t) => t.code)).toEqual([grammarCode]);
    const list = await on.send<AuditsResponse>("/audit");
    expect(list.body).toMatchObject({ current: null, last: { id: "audit-1", levels: { speaking: { level: "B2" } } }, next: { dueOn: "2027-03-24", due: false } });
    expect(await on.send("/audits/audit-1")).toMatchObject({ status: 200, body: { audit: { report: { text: { phonology: "W przybliżeniu C1." } } } } });
  });

  it("shows what was read in the Reading Room, for Claude too", async () => {
    const on = setup();
    await everyPart(on);
    on.storage.put("reading.json", JSON.stringify({ ...emptyReading(config.learnerId), days: { "2026-12-01": { seconds: 600, words: 1500 }, "2026-12-22": { seconds: 300, words: 800 } } }));
    const { body } = await on.send("/audits/audit-1/report", {});
    expect(body.audit.report!.reading).toEqual({ week: { seconds: 300, words: 800 }, total: { seconds: 900, words: 2300 }, checks: { count: 0, correct: 0, total: 0 } });
    expect(on.llm.requests.at(-1)!.prompt).toContain("2300");
  });

  it("asked for again, only finishes what failed, and never brings old Targets back", async () => {
    const on = setup();
    await everyPart(on);
    on.storage.beforeWrite = (path) => {
      if (path === GRAMMAR_TARGETS) throw new Error("GitHub is down");
    };
    expect(await on.send("/audits/audit-1/report", {})).toMatchObject({ status: 502, body: { error: "storage_unavailable" } });
    on.storage.beforeWrite = undefined;
    const calls = on.llm.requests.length;
    expect((await on.send<AuditsResponse>("/audit")).body.current).toMatchObject({ id: "audit-1", report: {} });
    expect((await on.send("/audits/audit-1/report", {})).status).toBe(201);
    expect(on.llm.requests).toHaveLength(calls);
    expect(on.stored<LearnerGrammarTargets>(GRAMMAR_TARGETS).active).toHaveLength(1);

    const later = on.stored<LearnerState>("state.json");
    on.storage.put("state.json", JSON.stringify({ ...later, targets: { ...later.targets, active: later.targets.active.filter((t) => t.code === practised) } }));
    const before = on.storage.files.get("state.json")!.sha;
    expect((await on.send("/audits/audit-1/report", {})).status).toBe(201);
    expect(on.storage.files.get("state.json")!.sha).toBe(before);
  });

  it("is not stored when Claude leaves out a part", async () => {
    const on = setup({ llm: claude({ report: { summary: "Krótko." } }) });
    await everyPart(on);
    expect(await on.send("/audits/audit-1/report", {})).toMatchObject({ status: 502, body: { error: "llm_unavailable" } });
    expect(on.stored<{ report: unknown }>(auditPath("audit-1")).report).toBeNull();
  });
});

describe("tests taken elsewhere", () => {
  it("stores a result once and shows it", async () => {
    const { send } = setup();
    const result = { id: "efset-2026-12", test: "ef-set", score: 58, reading: 60, listening: 56 };
    expect(await send("/audits/external", result)).toEqual({ status: 201, body: { external: [{ ...result, at: START }], efSetDue: null } });
    await send("/audits/external", result);
    expect((await send<AuditsResponse>("/audit")).body).toMatchObject({ external: [{ score: 58 }], efSetDue: null });
    expect(await send("/audits/external", { ...result, id: "efset-2026-13", score: 580 })).toMatchObject({ status: 400, body: { error: "invalid_result" } });
  });

  it("never writes over a file that does not read", async () => {
    const { send, storage } = setup();
    storage.put(AUDIT_INDEX, "{");
    expect((await send("/audits/external", { id: "efset-2026-12", test: "ef-set", score: 58 })).status).toBe(502);
    expect((await send("/audits", {})).status).toBe(502);
    expect(storage.files.get(AUDIT_INDEX)!.content).toBe("{");
  });
});

describe("POST /thresholds", () => {
  it("changes the promotion threshold of one item", async () => {
    const { send } = setup();
    expect(await send<SettingsResponse>("/thresholds", { code: practised, threshold: 74 })).toMatchObject({ status: 201, body: { settings: { thresholds: { [practised]: 74 } } } });
    expect(await send("/thresholds", { code: practised, threshold: 20 })).toMatchObject({ status: 400, body: { error: "invalid_threshold" } });
    expect(await send("/thresholds", { code: "X1", threshold: 74 })).toMatchObject({ status: 400 });
  });
});
