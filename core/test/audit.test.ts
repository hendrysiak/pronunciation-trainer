import { describe, expect, it } from "vitest";
import {
  addExternal,
  addSpeaking,
  addStage,
  addWriting,
  agreedItems,
  answerStage,
  AuditConflict,
  auditLevels,
  auditView,
  completeAudit,
  efSetDue,
  emptyAudits,
  InvalidSubmission,
  isExpired,
  linkDiagnosis,
  loadAuditTasks,
  loadGrammarCatalogue,
  loadPhonologyRubric,
  loadRubrics,
  newAudit,
  nextAudit,
  parseAudit,
  parseAudits,
  parseExternal,
  parseSpeakingTask,
  parseWritingTask,
  partDone,
  phonologyLevels,
  probeGrammarCounts,
  pronunciationLevels,
  readProbeDraft,
  readSpeakingScore,
  readWritingScore,
  requireAllParts,
  SCENARIO_TEXT_LIMITS,
  SPEAKING_TASKS,
  stageToAsk,
  withAudit,
  type AuditLevels,
  type AuditRecord,
  type CefrLevel,
  type DiagnosisSummary,
  type ProbeSkill,
  type ProbeStage,
  type SpeakingResult,
  type WritingResult,
} from "../src/index";
import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };
import tasksJson from "../../content/audit-tasks.v1.json" with { type: "json" };
import phonology from "../../skill/rubrics/phonology.v1.json" with { type: "json" };
import probes from "../../skill/rubrics/probes.v1.json" with { type: "json" };
import speaking from "../../skill/rubrics/speaking.v1.json" with { type: "json" };
import writing from "../../skill/rubrics/writing.v1.json" with { type: "json" };

const tasks = loadAuditTasks(tasksJson);
const grammar = loadGrammarCatalogue(grammarJson);
const START = new Date("2026-12-23T10:00:00.000Z");
const LATER = new Date("2026-12-24T10:00:00.000Z");
const days = (n: number) => new Date(START.getTime() + n * 86_400_000);

const fresh = (earlier = 0) => newAudit(tasks, { id: "audit-0001", learnerId: "owner", earlier, now: START });

function diagnosis(createdAt: string, completedAt: string | null): DiagnosisSummary {
  return { id: `d-${createdAt}`, createdAt, completedAt, passageVersion: 1, recording: null, whisper: null, answers: null, results: null };
}

const judged = (level: CefrLevel) => ({ level, comment: "Dobrze.", quotes: [] });

function spoke(kind: SpeakingResult["kind"], level: CefrLevel = "B2"): SpeakingResult {
  return {
    kind,
    taskId: `${kind}-1`,
    at: LATER.toISOString(),
    lines: [],
    pace: null,
    scores: { pronunciation: 90, accuracy: 80, prosody: 70 },
    criteria: { fluency: judged(level), vocabulary: judged(level), grammar: judged(level), interaction: judged(level) },
    pronunciation: pronunciationLevels({ pronunciation: 90, accuracy: 80, prosody: 70 }),
    promptVersion: 1,
    rubricVersion: 1,
    model: "m",
  };
}

const wrote: WritingResult = {
  taskId: "email-delay",
  at: LATER.toISOString(),
  text: "…",
  criteria: { content: judged("C1"), communication: judged("C1"), organisation: judged("C1"), language: judged("C1") },
  corrections: [],
  promptVersion: 1,
  rubricVersion: 1,
  model: "m",
};

function withPartA(record = fresh()): AuditRecord {
  const linked = linkDiagnosis(record, [diagnosis("2026-12-23T11:00:00.000Z", "2026-12-23T11:20:00.000Z")]);
  return SPEAKING_TASKS.reduce((r, kind) => addSpeaking(r, spoke(kind), LATER), linked);
}

function stage(level: ProbeStage["level"], items = 4): ProbeStage {
  return {
    level,
    title: null,
    text: null,
    items: Array.from({ length: items }, (_, i) => ({ question: `She ___ here ${i}.`, options: ["a", "b", "c", "d"], answer: 1, why: "Bo tak." })),
    answers: null,
    promptVersion: 1,
    model: "m",
    askedAt: LATER.toISOString(),
    answeredAt: null,
  };
}

/** Asks and answers sets until the probe ends: right up to `reached`, wrong above it. */
function probed(record: AuditRecord, skill: ProbeSkill, reached: readonly CefrLevel[]): AuditRecord {
  let next = record;
  for (let i = 0; ; i++) {
    let level;
    try {
      level = stageToAsk(next, skill, i, LATER)!;
    } catch (error) {
      expect(error).toBeInstanceOf(AuditConflict);
      return next;
    }
    next = addStage(next, skill, i, stage(level), LATER);
    next = answerStage(next, skill, i, [0, 1, 2, 3].map(() => (reached.includes(level) ? 1 : null)), LATER);
  }
}

function whole(): AuditRecord {
  let record = withPartA();
  for (const skill of ["listening", "reading", "grammar", "vocabulary"] as const) record = probed(record, skill, ["B1", "B2"]);
  return addWriting(record, wrote, LATER);
}

describe("the content of an audit", () => {
  it("has two tasks of every kind that fit a conversation, and complete rubrics", () => {
    for (const kind of SPEAKING_TASKS) expect(tasks.speaking.filter((t) => t.kind === kind).length).toBeGreaterThanOrEqual(2);
    for (const task of tasks.speaking) {
      for (const key of ["title", "brief", "partner", "opening"] as const) expect(task[key].length, `${task.id}.${key}`).toBeLessThanOrEqual(SCENARIO_TEXT_LIMITS[key]);
    }
    expect(loadRubrics({ speaking, writing, probes }).speaking.criteria.fluency.C1).toMatch(/\w/);
    expect(loadPhonologyRubric(phonology).criteria.prosody.B2).toMatch(/\w/);
  });

  it("is refused when a kind of task is missing", () => {
    expect(() => loadAuditTasks({ ...tasksJson, speaking: tasksJson.speaking.filter((t) => t.kind !== "discussion") })).toThrow("has no discussion");
  });

  it("takes other tasks for the next audit", () => {
    const [first, second] = [fresh(0), fresh(1)];
    expect(first.tasks.speaking.map((t) => t.kind)).toEqual([...SPEAKING_TASKS]);
    first.tasks.speaking.forEach((t, i) => expect(t.id).not.toBe(second.tasks.speaking[i]!.id));
    expect(first.tasks.writing.id).not.toBe(second.tasks.writing.id);
  });
});

describe("the parts of an audit", () => {
  it("keeps B and C closed until the diagnosis and all three speaking tasks are done", () => {
    let record = fresh();
    expect(() => stageToAsk(record, "listening", 0, LATER)).toThrow("opens when part A is done");
    expect(() => addWriting(record, wrote, LATER)).toThrow(AuditConflict);
    for (const kind of SPEAKING_TASKS) record = addSpeaking(record, spoke(kind), LATER);
    expect(partDone(record, "A")).toBe(false);
    record = linkDiagnosis(record, [diagnosis("2026-12-23T11:00:00.000Z", "2026-12-23T11:20:00.000Z")]);
    expect(partDone(record, "A")).toBe(true);
    expect(stageToAsk(record, "listening", 0, LATER)).toBe("B2");
    expect(auditView(record, LATER).parts).toEqual({ A: { done: true, open: true }, B: { done: false, open: true }, C: { done: false, open: true } });
  });

  it("takes only a diagnosis completed after the start and within the week", () => {
    const record = fresh();
    expect(linkDiagnosis(record, [diagnosis("2026-12-23T08:00:00.000Z", "2026-12-23T08:20:00.000Z")])).toBe(record);
    expect(linkDiagnosis(record, [diagnosis("2026-12-23T11:00:00.000Z", null)])).toBe(record);
    expect(linkDiagnosis(record, [diagnosis("2027-01-02T11:00:00.000Z", "2027-01-02T11:20:00.000Z")])).toBe(record);
  });

  it("closes after a week, but the report of a whole audit can come later", () => {
    const record = withPartA();
    expect(isExpired(record, days(6.9))).toBe(false);
    expect(isExpired(record, days(7))).toBe(true);
    expect(() => stageToAsk(record, "listening", 0, days(7))).toThrow("week of this audit is over");
    expect(() => requireAllParts(record)).toThrow("part B, part C");
    expect(isExpired(whole(), days(9))).toBe(false);
    expect(() => requireAllParts(whole())).not.toThrow();
  });

  it("counts a task sent again once", () => {
    const record = withPartA();
    expect(addSpeaking(record, spoke("discussion", "C2"), LATER)).toBe(record);
    const done = whole();
    expect(addWriting(done, wrote, LATER)).toBe(done);
  });
});

describe("a probe", () => {
  it("asks the next set only after the one before is answered, and hides its key until then", () => {
    let record = addStage(withPartA(), "grammar", 0, stage("B2"), LATER);
    expect(() => stageToAsk(record, "grammar", 1, LATER)).toThrow("not answered");
    expect(stageToAsk(record, "grammar", 0, LATER)).toBeNull();
    const asked = auditView(record, LATER).probes.grammar;
    expect(asked).toMatchObject({ hasNext: false, done: false, estimate: null });
    expect(JSON.stringify(asked)).not.toContain("Bo tak");
    expect(Object.keys(asked.stages[0]!.items[0]!)).toEqual(["question", "options"]);
    expect(() => answerStage(record, "grammar", 0, [1, 1, 1], LATER)).toThrow(InvalidSubmission);
    expect(() => answerStage(record, "grammar", 0, [1, 1, 1, 4], LATER)).toThrow(InvalidSubmission);
    record = answerStage(record, "grammar", 0, [1, 1, 1, null], LATER);
    expect(auditView(record, LATER).probes.grammar.stages[0]!.items[0]).toMatchObject({ answer: 1, why: "Bo tak." });
    // Three of four: one level up. Sent again: nothing changes.
    expect(stageToAsk(record, "grammar", 1, LATER)).toBe("C1");
    expect(answerStage(record, "grammar", 0, [0, 0, 0, 0], LATER)).toBe(record);
  });

  it("gives the levels of the whole audit", () => {
    expect(auditLevels(whole())).toEqual({
      // Twelve times B2 from Claude and three times C1 from Azure; judgements never give high confidence.
      speaking: { level: "B2", confidence: "medium" },
      pronunciation: { level: "C1", confidence: "medium" },
      listening: { level: "B2", confidence: "high" },
      reading: { level: "B2", confidence: "high" },
      grammar: { level: "B2", confidence: "high" },
      vocabulary: { level: "B2", confidence: "high" },
      writing: { level: "C1", confidence: "medium" },
    });
    expect(phonologyLevels(whole())).toEqual({ overall: { level: "C1", confidence: "medium" }, articulation: { level: "B2", confidence: "medium" }, prosody: { level: "B1", confidence: "low" } });
    expect(Object.values(auditLevels(fresh())).every((l) => l === null)).toBe(true);
  });
});

describe("a set Claude wrote", () => {
  const item = { question: "What does she say?", options: ["It rained", "It snowed", "It froze", "It was hot"], answer: "It rained", evidence: "it poured all day", why: "Bo „poured”." };
  const text = { title: "A trip", text: "We left early, but it poured all day, so we turned back." };

  it("keeps the questions that can be used, their options sorted", () => {
    const draft = readProbeDraft(
      {
        ...text,
        items: [
          item,
          { ...item, question: "No proof?", evidence: "it never happened" },
          { ...item, question: "No key?", answer: "It hailed" },
          { ...item, question: "Two alike?", options: ["It rained", "it rained", "It froze", "It was hot"] },
          { ...item, question: "Three?", options: item.options.slice(1), answer: "It froze" },
          item,
        ],
      },
      "listening",
      grammar,
    )!;
    expect(draft.items).toEqual([{ question: item.question, options: ["It froze", "It rained", "It snowed", "It was hot"], answer: 1, why: item.why, evidence: item.evidence }]);
    expect(readProbeDraft({ items: [item] }, "reading", grammar)).toBeNull();
  });

  it("needs one gap in a grammar question, and keeps only codes of the Grammar Catalogue", () => {
    const gap = { question: "If I ___ you, I would go.", options: ["were", "am", "be", "been"], answer: "were", why: "Drugi tryb.", code: grammar.items[0]!.code };
    const draft = readProbeDraft({ items: [gap, { ...gap, question: "He ___ to ___ it.", code: "other" }, { ...gap, question: "I wish it ___ true.", code: "other" }] }, "grammar", grammar)!;
    expect(draft.items.map((i) => i.code)).toEqual([grammar.items[0]!.code, undefined]);
  });

  it("drops a question on which the second look finds another answer, or two", () => {
    const items = stage("B2").items;
    const right = [{ question: 1, right: [2] }, { question: 2, right: [2, 3] }, { question: 3, right: [1] }];
    expect(agreedItems({ items: right }, items)).toEqual([items[0]]);
    expect(agreedItems({}, items)).toBeNull();
  });

  it("feeds the Grammar Profile", () => {
    const items = [
      { question: "If I ___ (be) you, I would go.", options: ["am", "be", "been", "were"], answer: 3, why: "", code: "GR1" },
      { question: "It ___ true.", options: ["am", "be", "been", "is"], answer: 3, why: "", code: "GR1" },
      { question: "I ___ so.", options: ["think", "thinks", "thinking", "thinked"], answer: 0, why: "" },
    ];
    expect(probeGrammarCounts([{ ...stage("B2"), items, answers: [0, null, 1] }, stage("C1")])).toEqual({
      GR1: { errors: 2, opportunities: 2, examples: [{ sentence: "If I am you, I would go.", corrected: "If I were you, I would go." }] },
    });
  });
});

describe("the speaking and writing tasks", () => {
  const lines = [
    { speaker: "partner" as const, text: "Go ahead." },
    { speaker: "learner" as const, text: `We moved our service to a queue. ${"It works much better now than before. ".repeat(9)}` },
  ];
  const body = { kind: "presentation", lines, pace: { words: 70, seconds: 40, wordsPerMinute: 105, pauses: 3, pauseSeconds: 2.5 }, scores: { pronunciation: 88, accuracy: 90, prosody: null } };

  it("reads what the app sends", () => {
    expect(parseSpeakingTask(body)).toEqual(body);
    expect(parseSpeakingTask({ ...body, pace: null, scores: null })).toMatchObject({ pace: null, scores: null });
    expect(() => parseSpeakingTask({ ...body, lines: [lines[0], { speaker: "learner", text: "We moved it." }] })).toThrow("fewer than 60 words");
    expect(() => parseSpeakingTask({ ...body, scores: { ...body.scores, accuracy: 120 } })).toThrow("scores.accuracy");
    expect(() => parseSpeakingTask({ ...body, kind: "song" })).toThrow("kind");
    expect(() => parseWritingTask({ text: "Dear Ms Parker, it is late." })).toThrow("fewer than 60 words");
  });

  it("keeps only quotes of what was really said", () => {
    const criterion = { quotes: ["moved our service, to a queue", "Go ahead", "I never said this"], comment: "Jasno.", level: "B2" };
    const answer = { fluency: criterion, vocabulary: criterion, grammar: criterion, interaction: criterion };
    expect(readSpeakingScore(answer, lines)!.fluency).toEqual({ level: "B2", comment: "Jasno.", quotes: ["moved our service, to a queue"] });
    expect(readSpeakingScore({ ...answer, grammar: { ...criterion, level: "B3" } }, lines)).toBeNull();
    expect(readSpeakingScore({ fluency: criterion }, lines)).toBeNull();
  });

  it("keeps only corrections of what was really written", () => {
    const criterion = { quotes: [], comment: "Jasno.", level: "C1" };
    const correction = { wrong: "informations", right: "information", why: "Niepoliczalne." };
    const score = readWritingScore(
      { content: criterion, communication: criterion, organisation: criterion, language: criterion, corrections: [correction, { ...correction, wrong: "advices" }, { ...correction, right: "informations" }] },
      "I send you some informations.",
    );
    expect(score!.corrections).toEqual([correction]);
  });
});

describe("the index of audits", () => {
  const levels = (receptive: CefrLevel): AuditLevels => ({ ...auditLevels(fresh()), listening: { level: receptive, confidence: "high" }, reading: { level: receptive, confidence: "high" } });

  it("makes the next audit due 13 weeks after the last one", () => {
    let audits = withAudit(emptyAudits("owner"), fresh());
    expect(nextAudit(audits, START)).toEqual({ dueOn: "2026-12-23", due: true });
    audits = completeAudit(audits, "audit-0001", levels("B2"), START);
    expect(nextAudit(audits, LATER)).toEqual({ dueOn: "2027-03-24", due: false });
    expect(nextAudit(audits, new Date("2027-03-24T01:00:00Z")).due).toBe(true);
    // Listed and completed once.
    expect(withAudit(audits, fresh())).toBe(audits);
    expect(completeAudit(audits, "audit-0001", levels("C2"), LATER)).toEqual(audits);
  });

  it("asks for the EF SET at the start, after a year, or when it is far from the audit", () => {
    const ef = (score: number) => parseExternal({ id: `efset-${score}xx`, test: "ef-set", score });
    let audits = withAudit(emptyAudits("owner"), fresh());
    expect(efSetDue(audits, START)).toBe("first");
    audits = addExternal(audits, ef(55), START);
    expect(efSetDue(audits, START)).toBeNull();
    expect(efSetDue(audits, days(365))).toBe("yearly");
    expect(efSetDue(completeAudit(audits, "audit-0001", levels("B2"), LATER), LATER)).toBeNull();
    const gap = completeAudit(audits, "audit-0001", levels("C1"), LATER);
    expect(efSetDue(gap, LATER)).toBe("gap");
    expect(efSetDue(addExternal(gap, ef(56), days(2)), days(3))).toBeNull();
  });

  it("checks a result entered by hand", () => {
    expect(parseExternal({ id: "vst-00001", test: "vocabulary-size", score: 9200 })).toEqual({ id: "vst-00001", test: "vocabulary-size", score: 9200 });
    expect(() => parseExternal({ id: "efset-0001", test: "ef-set", score: 101 })).toThrow("score");
    expect(() => parseExternal({ id: "vst-00001", test: "vocabulary-size", score: 9200, reading: 50 })).toThrow("only the EF SET");
  });

  it("reads what it stored and nothing else", () => {
    const round = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;
    expect(parseAudit(round(whole()))).toEqual(whole());
    expect(parseAudit({ ...whole(), probes: {} })).toBeNull();
    expect(parseAudit({ ...whole(), schemaVersion: 99 })).toBeNull();
    const audits = completeAudit(withAudit(emptyAudits("owner"), fresh()), "audit-0001", auditLevels(whole()), LATER);
    expect(parseAudits(round(audits))).toEqual(audits);
    expect(parseAudits({ ...audits, external: [{}] })).toBeNull();
  });
});
