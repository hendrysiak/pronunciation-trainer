// The Skills Audit: three parts within one week. Part A is a Pronunciation
// Diagnosis and three speaking tasks, B listening and reading, C grammar,
// vocabulary and writing. One record holds a whole audit; an index lists the
// audits and the results of tests taken elsewhere. Scoring of what Claude
// judged is in audit-scoring.ts, the questions of the probes in
// audit-probes.ts, the report in audit-report.ts.
import { CEFR_LEVELS, atMost, isCefrLevel, levelFromEfSet, levelNumber, meanLevel, probeEstimate, type LevelEstimate, type ProbeLevel } from "./cefr";
import { nextStageLevel, probeSets, stageView, type ProbeItem, type ProbeStage, type StageView } from "./audit-probes";
import type { AuditReport } from "./audit-report";
import type { SpeakingResult, WritingResult } from "./audit-scoring";
import { PROBE_SKILLS, SPEAKING_TASKS, type AuditTasks, type ProbeSkill, type SpeakingTask, type SpeakingTaskKind, type WritingTask } from "./content/audit";
import type { DiagnosisSummary } from "./diagnosis";
import { dayOf, InvalidSubmission } from "./records";
import { SCHEMA_VERSION } from "./session";
import { parseRecordId, readFields } from "./transcript";
import { addDays } from "./trend";

/** Every part is done within this many days of the start. */
export const AUDIT_DAYS = 7;
/** About every 3 months, counted from the end of the last audit. */
export const AUDIT_INTERVAL_DAYS = 91;
/** The EF SET is taken again at the earliest after this long, unless its level is far from ours. */
export const EXTERNAL_INTERVAL_DAYS = 365;

export const AUDIT_PARTS = ["A", "B", "C"] as const;
export type AuditPart = (typeof AUDIT_PARTS)[number];

/** Which part each probe belongs to. */
export const PROBE_PART: Readonly<Record<ProbeSkill, AuditPart>> = { listening: "B", reading: "B", grammar: "C", vocabulary: "C" };

/** The skills that get a CEFR level, in the order they are shown. */
export const AUDIT_SKILLS = ["speaking", "pronunciation", "listening", "reading", "grammar", "vocabulary", "writing"] as const;
export type AuditSkill = (typeof AUDIT_SKILLS)[number];
/** Null: not measured, or too little to tell. */
export type AuditLevels = Record<AuditSkill, LevelEstimate | null>;

/** The three scales of the CEFR's Phonological control. */
export interface PhonologyLevels {
  overall: LevelEstimate | null;
  articulation: LevelEstimate | null;
  prosody: LevelEstimate | null;
}

export interface AuditRecord {
  id: string;
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** ISO 8601, UTC. */
  createdAt: string;
  updatedAt: string;
  /** The tasks picked when it started, so a change of content never touches an audit in progress. */
  tasksVersion: number;
  tasks: { speaking: SpeakingTask[]; writing: WritingTask };
  /** The Pronunciation Diagnosis of Part A, once one was completed after the start. */
  diagnosisId: string | null;
  speaking: SpeakingResult[];
  probes: Record<ProbeSkill, ProbeStage[]>;
  writing: WritingResult | null;
  report: AuditReport | null;
}

export const EXTERNAL_TESTS = ["ef-set", "vocabulary-size"] as const;
export type ExternalTest = (typeof EXTERNAL_TESTS)[number];

/** The result of a test taken elsewhere and entered by hand. */
export interface ExternalResult {
  id: string;
  test: ExternalTest;
  /** ISO 8601: when it was entered. */
  at: string;
  /** EF SET: 1–100. Vocabulary Size Test: word families. */
  score: number;
  /** EF SET only, when known. */
  reading?: number;
  listening?: number;
}

/** An audit as the index lists it. */
export interface AuditSummary {
  id: string;
  createdAt: string;
  /** Set when its report was stored and applied. */
  completedAt: string | null;
  levels: AuditLevels | null;
}

/** One document in the data repo. What was entered by hand cannot be rebuilt. */
export interface LearnerAudits {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** Oldest first. */
  audits: AuditSummary[];
  external: ExternalResult[];
}

/** The audit does not allow this now: a part is closed, a task is done, the week is over. */
export class AuditConflict extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuditConflict";
  }
}

// ---- Starting ----

export function emptyAudits(learnerId: string): LearnerAudits {
  return { learnerId, schemaVersion: SCHEMA_VERSION, audits: [], external: [] };
}

/** A new audit; its tasks are taken in turn, so the next audit has other ones. `earlier`: audits started before. */
export function newAudit(tasks: AuditTasks, meta: { id: string; learnerId: string; earlier: number; now: Date }): AuditRecord {
  const at = meta.now.toISOString();
  const inTurn = <T>(list: readonly T[]): T => list[meta.earlier % list.length]!;
  return {
    id: meta.id,
    learnerId: meta.learnerId,
    schemaVersion: SCHEMA_VERSION,
    createdAt: at,
    updatedAt: at,
    tasksVersion: tasks.version,
    tasks: { speaking: SPEAKING_TASKS.map((kind) => inTurn(tasks.speaking.filter((t) => t.kind === kind))), writing: inTurn(tasks.writing) },
    diagnosisId: null,
    speaking: [],
    probes: { listening: [], reading: [], grammar: [], vocabulary: [] },
    writing: null,
    report: null,
  };
}

export function withAudit(audits: LearnerAudits, { id, createdAt }: Pick<AuditRecord, "id" | "createdAt">): LearnerAudits {
  return audits.audits.some((a) => a.id === id) ? audits : { ...audits, audits: [...audits.audits, { id, createdAt, completedAt: null, levels: null }] };
}

/** Marks an audit as completed with the levels of its report; the first time counts. */
export function completeAudit(audits: LearnerAudits, id: string, levels: AuditLevels, now: Date): LearnerAudits {
  return { ...audits, audits: audits.audits.map((a) => (a.id === id && a.completedAt === null ? { ...a, completedAt: now.toISOString(), levels } : a)) };
}

export interface NextAudit {
  /** The first UTC day it is due, `YYYY-MM-DD`. */
  dueOn: string;
  due: boolean;
}

export function nextAudit(audits: LearnerAudits, now: Date): NextAudit {
  const last = lastCompleted(audits);
  const dueOn = last ? addDays(dayOf(last.completedAt!), AUDIT_INTERVAL_DAYS) : dayOf(now);
  return { dueOn, due: dayOf(now) >= dueOn };
}

export function lastCompleted(audits: LearnerAudits): AuditSummary | null {
  return audits.audits.filter((a) => a.completedAt !== null).at(-1) ?? null;
}

/** The last audit when it has no report yet: in progress, or run out of time. */
export function unfinishedAudit(audits: LearnerAudits): AuditSummary | null {
  const last = audits.audits.at(-1);
  return last && last.completedAt === null ? last : null;
}

// ---- What is done and what is open ----

export function probeDone(record: AuditRecord, skill: ProbeSkill): boolean {
  const stages = record.probes[skill];
  return stages.length > 0 && stages.every((s) => s.answers !== null) && nextStageLevel(skill, stages) === null;
}

export function partDone(record: AuditRecord, part: AuditPart): boolean {
  if (part === "A") return record.diagnosisId !== null && SPEAKING_TASKS.every((kind) => record.speaking.some((s) => s.kind === kind));
  const probes = PROBE_SKILLS.filter((s) => PROBE_PART[s] === part).every((s) => probeDone(record, s));
  return probes && (part === "B" || record.writing !== null);
}

const allDone = (record: AuditRecord) => AUDIT_PARTS.every((p) => partDone(record, p));

/** The week is over with a part missing. With every part done the report can still be made later. */
export function isExpired(record: AuditRecord, now: Date): boolean {
  return !allDone(record) && now.getTime() >= Date.parse(record.createdAt) + AUDIT_DAYS * 86_400_000;
}

/** Throws an AuditConflict unless a task of this part can be done now: B and C only after A. */
export function requireOpen(record: AuditRecord, part: AuditPart, now: Date): void {
  if (record.report) throw new AuditConflict("the audit is finished");
  if (isExpired(record, now)) throw new AuditConflict("the week of this audit is over");
  if (part !== "A" && !partDone(record, "A")) throw new AuditConflict(`part ${part} opens when part A is done`);
}

/** The report needs every part. */
export function requireAllParts(record: AuditRecord): void {
  const missing = AUDIT_PARTS.filter((p) => !partDone(record, p));
  if (missing.length > 0) throw new AuditConflict(`not done yet: ${missing.map((p) => `part ${p}`).join(", ")}`);
}

/** The audit with its diagnosis: the first one completed after the start, within the week. The same object when there is none. */
export function linkDiagnosis(record: AuditRecord, diagnoses: readonly DiagnosisSummary[]): AuditRecord {
  if (record.diagnosisId !== null) return record;
  const until = new Date(Date.parse(record.createdAt) + AUDIT_DAYS * 86_400_000).toISOString();
  const found = diagnoses
    .filter((d) => d.completedAt !== null && d.completedAt >= record.createdAt && d.completedAt < until)
    .sort((a, b) => a.completedAt!.localeCompare(b.completedAt!))[0];
  return found ? { ...record, diagnosisId: found.id } : record;
}

// ---- Adding results; a task sent again changes nothing ----

export function addSpeaking(record: AuditRecord, result: SpeakingResult, now: Date): AuditRecord {
  if (record.speaking.some((s) => s.kind === result.kind)) return record;
  requireOpen(record, "A", now);
  return touched({ ...record, speaking: [...record.speaking, result] }, now);
}

export function addWriting(record: AuditRecord, result: WritingResult, now: Date): AuditRecord {
  if (record.writing) return record;
  requireOpen(record, "C", now);
  return touched({ ...record, writing: result }, now);
}

/** The level to ask stage `index` of a probe at; null when that stage was made before. Throws an AuditConflict when it cannot be asked. */
export function stageToAsk(record: AuditRecord, skill: ProbeSkill, index: number, now: Date): ProbeLevel | null {
  const stages = record.probes[skill];
  if (index < stages.length) return null;
  requireOpen(record, PROBE_PART[skill], now);
  if (index > stages.length || (stages.length > 0 && stages.at(-1)!.answers === null)) throw new AuditConflict("the set before this one is not answered");
  const level = nextStageLevel(skill, stages);
  if (!level) throw new AuditConflict("this test is finished");
  return level;
}

export function addStage(record: AuditRecord, skill: ProbeSkill, index: number, stage: ProbeStage, now: Date): AuditRecord {
  if (stageToAsk(record, skill, index, now) === null) return record;
  return touched({ ...record, probes: { ...record.probes, [skill]: [...record.probes[skill], stage] } }, now);
}

/** Answers are option numbers; null when the Learner did not know. */
export function answerStage(record: AuditRecord, skill: ProbeSkill, index: number, answers: readonly (number | null)[], now: Date): AuditRecord {
  const stage = record.probes[skill][index];
  if (!stage) throw new AuditConflict("this set was not asked yet");
  if (stage.answers !== null) return record;
  requireOpen(record, PROBE_PART[skill], now);
  if (answers.length !== stage.items.length || answers.some((a, i) => a !== null && !(a in stage.items[i]!.options))) {
    throw new InvalidSubmission("answers", "must hold one option number or null for each question");
  }
  const answered: ProbeStage = { ...stage, answers: [...answers], answeredAt: now.toISOString() };
  return touched({ ...record, probes: { ...record.probes, [skill]: record.probes[skill].map((s, i) => (i === index ? answered : s)) } }, now);
}

export function withReport(record: AuditRecord, report: AuditReport, now: Date): AuditRecord {
  return record.report ? record : touched({ ...record, report }, now);
}

const touched = (record: AuditRecord, now: Date): AuditRecord => ({ ...record, updatedAt: now.toISOString() });

/** Reads `POST /audits/:id/probes`: `{ skill, stage }`, the set to ask for, counted from 0. Throws InvalidSubmission. */
export function parseStageRequest(body: unknown): { skill: ProbeSkill; stage: number } {
  return stageOf(readFields(body, "body", ["skill", "stage"]));
}

/** Reads `POST /audits/:id/answers`: `{ skill, stage, answers }`. Throws InvalidSubmission. */
export function parseStageAnswers(body: unknown): { skill: ProbeSkill; stage: number; answers: (number | null)[] } {
  const o = readFields(body, "body", ["skill", "stage", "answers"]);
  if (!Array.isArray(o.answers) || !o.answers.every((a) => a === null || (Number.isInteger(a) && a >= 0))) throw new InvalidSubmission("answers", "must be a list of option numbers or nulls");
  return { ...stageOf(o), answers: o.answers as (number | null)[] };
}

function stageOf({ skill: value, stage }: Record<string, unknown>): { skill: ProbeSkill; stage: number } {
  const skill = PROBE_SKILLS.find((s) => s === value);
  if (!skill) throw new InvalidSubmission("skill", `must be one of ${PROBE_SKILLS.join(", ")}`);
  if (typeof stage !== "number" || !Number.isInteger(stage) || stage < 0) throw new InvalidSubmission("stage", "must be the number of a set");
  return { skill, stage };
}

// ---- Levels ----

/** Judgements and Azure's scores never give more than medium confidence: nobody calibrated them on this Learner. */
const judged = (estimate: LevelEstimate | null): LevelEstimate | null => estimate && { ...estimate, confidence: atMost(estimate.confidence, "medium") };

/** The three Phonological control scales, from Azure's scores in the speaking tasks. */
export function phonologyLevels(record: Pick<AuditRecord, "speaking">): PhonologyLevels {
  const scale = (of: (p: NonNullable<SpeakingResult["pronunciation"]>) => (typeof CEFR_LEVELS)[number] | null) =>
    judged(meanLevel(record.speaking.flatMap((s) => (s.pronunciation && of(s.pronunciation)) ?? [])));
  const prosody = scale((p) => p.prosody);
  // Azure's prosody score is an Indicative Measure.
  return { overall: scale((p) => p.overall), articulation: scale((p) => p.articulation), prosody: prosody && { ...prosody, confidence: "low" } };
}

export function auditLevels(record: Pick<AuditRecord, "speaking" | "probes" | "writing">): AuditLevels {
  const speaking = record.speaking.flatMap((s) => [...Object.values(s.criteria).map((c) => c.level), ...(s.pronunciation ? [s.pronunciation.overall] : [])]);
  const probe = (skill: ProbeSkill) => probeEstimate(probeSets(record.probes[skill]));
  return {
    speaking: judged(meanLevel(speaking)),
    pronunciation: phonologyLevels(record).overall,
    listening: probe("listening"),
    reading: probe("reading"),
    grammar: probe("grammar"),
    vocabulary: probe("vocabulary"),
    writing: judged(meanLevel(record.writing ? Object.values(record.writing.criteria).map((c) => c.level) : [])),
  };
}

// ---- Tests taken elsewhere ----

/** Ranges of what can be entered: the Vocabulary Size Test counts up to 20,000 word families in its longest version. */
const EXTERNAL_RANGE: Readonly<Record<ExternalTest, { min: number; max: number }>> = {
  "ef-set": { min: 1, max: 100 },
  "vocabulary-size": { min: 100, max: 20_000 },
};

/** Reads `POST /audits/external`: `{ id, test, score, reading?, listening? }`. Throws InvalidSubmission. */
export function parseExternal(body: unknown): Omit<ExternalResult, "at"> {
  const o = readFields(body, "body", ["id", "test", "score", "reading", "listening"]);
  const test = EXTERNAL_TESTS.find((t) => t === o.test);
  if (!test) throw new InvalidSubmission("test", `must be one of ${EXTERNAL_TESTS.join(", ")}`);
  const { min, max } = EXTERNAL_RANGE[test];
  const score = (value: unknown, path: string) => {
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw new InvalidSubmission(path, `must be a whole number from ${min} to ${max}`);
    return value;
  };
  if (test !== "ef-set" && (o.reading !== undefined || o.listening !== undefined)) throw new InvalidSubmission("body", "only the EF SET has scores by skill");
  return {
    id: parseRecordId(o.id),
    test,
    score: score(o.score, "score"),
    ...(o.reading === undefined ? {} : { reading: score(o.reading, "reading") }),
    ...(o.listening === undefined ? {} : { listening: score(o.listening, "listening") }),
  };
}

export function addExternal(audits: LearnerAudits, result: Omit<ExternalResult, "at">, now: Date): LearnerAudits {
  return audits.external.some((e) => e.id === result.id) ? audits : { ...audits, external: [...audits.external, { ...result, at: now.toISOString() }] };
}

export function latestExternal(audits: LearnerAudits, test: ExternalTest): ExternalResult | null {
  return audits.external.filter((e) => e.test === test).at(-1) ?? null;
}

/** The mean of the audit's listening and reading, which is what the EF SET measures. */
function receptiveLevel(levels: AuditLevels | null) {
  return levels && meanLevel([levels.listening, levels.reading].flatMap((l) => (l ? [l.level] : [])))?.level;
}

/**
 * Why to take the EF SET now: `first` at the start, `yearly` a year after the
 * last one, `gap` when an audit completed after it differs from it by a level
 * or more. Null: not needed.
 */
export function efSetDue(audits: LearnerAudits, now: Date): "first" | "yearly" | "gap" | null {
  const last = latestExternal(audits, "ef-set");
  if (!last) return "first";
  if (now.getTime() - Date.parse(last.at) >= EXTERNAL_INTERVAL_DAYS * 86_400_000) return "yearly";
  const audit = lastCompleted(audits);
  const ours = receptiveLevel(audit?.levels ?? null);
  // An audit is compared only with a result from before its end: after a gap one new EF SET is enough.
  return ours && audit!.completedAt! > last.at && ours !== levelFromEfSet(last.score) ? "gap" : null;
}

// ---- What the app sees ----

export interface ProbeView {
  stages: StageView[];
  /** The next set can be asked for. */
  hasNext: boolean;
  done: boolean;
  /** Null until it is done. */
  estimate: LevelEstimate | null;
}

export interface AuditView {
  id: string;
  createdAt: string;
  /** ISO 8601: the end of its week. */
  expiresAt: string;
  expired: boolean;
  tasks: AuditRecord["tasks"];
  parts: Record<AuditPart, { done: boolean; open: boolean }>;
  diagnosisDone: boolean;
  speaking: Record<SpeakingTaskKind, SpeakingResult | null>;
  probes: Record<ProbeSkill, ProbeView>;
  writing: WritingResult | null;
  report: AuditReport | null;
}

/** Body of `GET /audit`. */
export interface AuditsResponse {
  /** The unfinished audit; null when none was started since the last report. */
  current: AuditView | null;
  last: AuditSummary | null;
  next: NextAudit;
  external: ExternalResult[];
  efSetDue: "first" | "yearly" | "gap" | null;
}

/** Body of every answer about one audit. */
export interface AuditResponse {
  audit: AuditView;
}

/** The audit without the answer keys of questions still to be answered. */
export function auditView(record: AuditRecord, now: Date): AuditView {
  const expired = isExpired(record, now);
  const partA = partDone(record, "A");
  const part = (p: AuditPart) => ({ done: partDone(record, p), open: !expired && !record.report && (p === "A" || partA) });
  const probe = (skill: ProbeSkill): ProbeView => {
    const stages = record.probes[skill];
    const done = probeDone(record, skill);
    return { stages: stages.map(stageView), hasNext: !done && stages.every((s) => s.answers !== null), done, estimate: done ? probeEstimate(probeSets(stages)) : null };
  };
  return {
    id: record.id,
    createdAt: record.createdAt,
    expiresAt: new Date(Date.parse(record.createdAt) + AUDIT_DAYS * 86_400_000).toISOString(),
    expired,
    tasks: record.tasks,
    parts: { A: part("A"), B: part("B"), C: part("C") },
    diagnosisDone: record.diagnosisId !== null,
    speaking: Object.fromEntries(SPEAKING_TASKS.map((kind) => [kind, record.speaking.find((s) => s.kind === kind) ?? null])) as AuditView["speaking"],
    probes: { listening: probe("listening"), reading: probe("reading"), grammar: probe("grammar"), vocabulary: probe("vocabulary") },
    writing: record.writing,
    report: record.report,
  };
}

// ---- Reading what is stored ----

/** Reads a stored audit; null if it is not one, so the caller never writes over it. */
export function parseAudit(value: unknown): AuditRecord | null {
  if (!isStored(value) || typeof value.id !== "string" || !isDate(value.createdAt) || !isDate(value.updatedAt)) return null;
  const { tasks, probes, speaking, diagnosisId, writing, report } = value;
  if (!isRecord(tasks) || !Array.isArray(tasks.speaking) || !isRecord(tasks.writing)) return null;
  if (!isRecord(probes) || !PROBE_SKILLS.every((s) => Array.isArray(probes[s]) && (probes[s] as unknown[]).every(isStage))) return null;
  if (!Array.isArray(speaking) || !speaking.every((s) => isRecord(s) && (SPEAKING_TASKS as readonly unknown[]).includes(s.kind) && isJudged(s))) return null;
  if (diagnosisId !== null && typeof diagnosisId !== "string") return null;
  if ((writing !== null && !(isRecord(writing) && isJudged(writing))) || (report !== null && !isRecord(report))) return null;
  return value as unknown as AuditRecord;
}

/** Reads the stored index; null if it is not one, so the caller never writes over it. */
export function parseAudits(value: unknown): LearnerAudits | null {
  if (!isStored(value) || !Array.isArray(value.audits) || !Array.isArray(value.external)) return null;
  const audits = value.audits.every(
    (a: unknown) => isRecord(a) && typeof a.id === "string" && isDate(a.createdAt) && (a.completedAt === null || isDate(a.completedAt)) && (a.levels === null || isLevels(a.levels)),
  );
  const external = value.external.every((e: unknown) => isRecord(e) && typeof e.id === "string" && (EXTERNAL_TESTS as readonly unknown[]).includes(e.test) && isDate(e.at) && typeof e.score === "number");
  return audits && external ? (value as unknown as LearnerAudits) : null;
}

const isLevels = (value: unknown) => isRecord(value) && AUDIT_SKILLS.every((s) => value[s] === null || (isRecord(value[s]) && isCefrLevel(value[s].level)));
const isJudged = (value: Record<string, unknown>) => isRecord(value.criteria) && Object.values(value.criteria).every((c) => isRecord(c) && isCefrLevel(c.level));
const isItem = (i: unknown): i is ProbeItem => isRecord(i) && typeof i.question === "string" && Array.isArray(i.options) && Number.isInteger(i.answer);
const isStage = (s: unknown): s is ProbeStage =>
  isRecord(s) && isCefrLevel(s.level) && levelNumber(s.level) > 0 && Array.isArray(s.items) && s.items.every(isItem) && (s.answers === null || Array.isArray(s.answers));

function isStored(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && value.schemaVersion === SCHEMA_VERSION && typeof value.learnerId === "string";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}
