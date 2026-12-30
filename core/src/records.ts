// Stored Attempts and the state derived from them. The Worker writes these
// records to the private data repo; the app sends only submissions.
import type { Attempt, AttemptScores, PhonemeAlternative, PhonemeScore, WordErrorType, WordScore } from "./attempt";
import { PASSAGE_ANNOTATIONS, type Catalogue, type PassageAnnotation } from "./content/catalogue";
import { addDetections, detectErrors, MAX_EXAMPLES, type Detections } from "./detection";
import { parseDiagnosisSummary, type DiagnosisSummary } from "./diagnosis";
import { SCHEMA_VERSION } from "./session";
import { defaultSettings, noTargets, parseSettings, parseTargets, type Settings, type Targets } from "./targets";

/** Where an Attempt was recorded. Only natural speech (diagnosis, free practice) will feed the Error Profile. */
export const ACTIVITIES = [
  "scoring-test",
  "diagnosis",
  "targeted-practice",
  "free-practice",
  "target-check",
  "word-review",
] as const;
export type Activity = (typeof ACTIVITIES)[number];

/** Natural speech: the only Attempts whose errors feed the Error Profile. Targeted Practice never does. */
export const PROFILE_ACTIVITIES: readonly Activity[] = ["diagnosis", "free-practice"];

/** What the app sends for one scored recording: scores and transcript, never audio. */
export interface AttemptSubmission {
  activity: Activity;
  /** How long the microphone streamed to Azure, for the monthly usage counter. */
  audioSeconds: number;
  attempt: Attempt;
  /**
   * Prosodic annotations of the passage chunk that was read (e.g. a yes/no
   * question), so the utterance items can count it. Absent for free speech.
   */
  annotations?: PassageAnnotation[];
}

/** One stored Attempt: append-only, never changed after it is written. */
export interface AttemptRecord extends AttemptSubmission {
  id: string;
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** ISO 8601, UTC, set by the Worker. */
  createdAt: string;
  /** The Pronunciation Diagnosis the Attempt was recorded in, if any; set by the Worker. */
  diagnosisId?: string;
  /** Which part of that diagnosis (e.g. `chunk-3`, `fresh-0`, `words-2`, `free-speech`), so results on each text stay apart. */
  part?: string;
  /** The catalogue code of the Target a Targeted Practice Attempt trained; set by the Worker. */
  target?: string;
}

/** Azure Speech F0: 5 hours of audio a month. */
export const AZURE_F0_MONTHLY_SECONDS = 5 * 60 * 60;

/** Limits that keep one submission small; real Attempts are far below them. */
export const SUBMISSION_LIMITS = {
  attemptsPerRequest: 20,
  /** recognizeOnce stops after about 30 s of speech; a long silence before it still counts. */
  audioSeconds: 600,
  textLength: 2000,
  words: 300,
  phonemesPerWord: 40,
  alternativesPerPhoneme: 10,
  tokenLength: 64,
  annotations: 20,
} as const;

/** A submission the schema refuses: unknown fields (such as audio), wrong types or sizes. */
export class InvalidSubmission extends Error {
  constructor(readonly path: string, problem: string) {
    super(`${path}: ${problem}`);
    this.name = "InvalidSubmission";
  }
}

/**
 * Reads the body of `POST /attempts`: `{ attempts: AttemptSubmission[] }`.
 * Every object must hold exactly the known fields, so audio (or anything else
 * unexpected) cannot be stored, under any name.
 */
export function parseSubmissions(body: unknown): AttemptSubmission[] {
  const root = object(body, "body", ["attempts"]);
  const list = array(root.attempts, "attempts", SUBMISSION_LIMITS.attemptsPerRequest);
  if (list.length === 0) throw new InvalidSubmission("attempts", "is empty");
  return list.map((item, i) => parseSubmission(item, `attempts[${i}]`));
}

/** Short enough that `<batchId>-<n>` fits a record id. */
const BATCH_ID = /^[a-z0-9][a-z0-9-]{7,55}$/;

/**
 * Reads the body of `POST /attempts` with its optional `batchId`. The app
 * chooses the id, so a batch sent again after a lost answer is stored once.
 */
export function parseAttemptBatch(body: unknown): { batchId: string | null; attempts: AttemptSubmission[] } {
  const root = object(body, "body", ["attempts"], ["batchId"]);
  const batchId = root.batchId ?? null;
  if (batchId !== null && (typeof batchId !== "string" || !BATCH_ID.test(batchId))) {
    throw new InvalidSubmission("batchId", "must be 8–56 lowercase letters, digits or dashes");
  }
  return { batchId, attempts: parseSubmissions({ attempts: root.attempts }) };
}

/** Reads one stored record back, e.g. when rebuilding the state; same strictness as a submission. */
export function parseRecord(value: unknown, path = "record"): AttemptRecord {
  const raw = object(
    value,
    path,
    ["id", "learnerId", "schemaVersion", "createdAt", "activity", "audioSeconds", "attempt"],
    ["annotations", "diagnosisId", "part", "target"],
  );
  if (raw.schemaVersion !== SCHEMA_VERSION) throw new InvalidSubmission(`${path}.schemaVersion`, "is not supported");
  const createdAt = text(raw.createdAt, `${path}.createdAt`, SUBMISSION_LIMITS.tokenLength);
  if (Number.isNaN(Date.parse(createdAt))) throw new InvalidSubmission(`${path}.createdAt`, "is not a date");
  const { activity, audioSeconds, attempt, annotations } = parseSubmission(
    {
      activity: raw.activity,
      audioSeconds: raw.audioSeconds,
      attempt: raw.attempt,
      ...(raw.annotations === undefined ? {} : { annotations: raw.annotations }),
    },
    path,
  );
  return {
    id: text(raw.id, `${path}.id`, SUBMISSION_LIMITS.tokenLength),
    learnerId: text(raw.learnerId, `${path}.learnerId`, SUBMISSION_LIMITS.tokenLength),
    schemaVersion: SCHEMA_VERSION,
    createdAt,
    activity,
    audioSeconds,
    attempt,
    ...(annotations === undefined ? {} : { annotations }),
    ...(raw.diagnosisId === undefined
      ? {}
      : { diagnosisId: text(raw.diagnosisId, `${path}.diagnosisId`, SUBMISSION_LIMITS.tokenLength) }),
    ...(raw.part === undefined ? {} : { part: text(raw.part, `${path}.part`, SUBMISSION_LIMITS.tokenLength) }),
    ...(raw.target === undefined ? {} : { target: text(raw.target, `${path}.target`, SUBMISSION_LIMITS.tokenLength) }),
  };
}

/** A submission made into a record; the caller supplies the id and the time. */
export function toRecord(
  submission: AttemptSubmission,
  meta: { id: string; learnerId: string; createdAt: Date; diagnosisId?: string; part?: string; target?: string },
): AttemptRecord {
  return {
    id: meta.id,
    learnerId: meta.learnerId,
    schemaVersion: SCHEMA_VERSION,
    createdAt: meta.createdAt.toISOString(),
    ...submission,
    ...(meta.diagnosisId === undefined ? {} : { diagnosisId: meta.diagnosisId }),
    ...(meta.part === undefined ? {} : { part: meta.part }),
    ...(meta.target === undefined ? {} : { target: meta.target }),
  };
}

/** The UTC day of a record, `YYYY-MM-DD`: the unit Attempts are grouped by. */
export function dayOf(iso: string | Date): string {
  return new Date(iso).toISOString().slice(0, 10);
}

/** The UTC month, `YYYY-MM`: Azure's free allowance is monthly. */
export function monthOf(iso: string | Date): string {
  return new Date(iso).toISOString().slice(0, 7);
}

// ---- Derived state ----

/** What one day file adds up to. Older days keep less of it: see `compactDays`. */
export interface DaySummary {
  attempts: number;
  /** Seconds of audio scored by Azure. */
  audioSeconds: number;
  /** createdAt of the day's latest record. */
  lastAt: string;
  /** Errors and opportunities per catalogue item, from the day's natural-speech Attempts only. */
  items: Detections;
  /**
   * Ids of the records counted, sorted. Only the newest day has them: its file
   * still grows, and with them only the lines not counted yet have to be read.
   */
  ids?: string[];
}

/**
 * Days kept with their examples: the Error Profile's window (PROFILE_WINDOW_DAYS).
 * Written out, like COUNT_DAYS, because importing it here would load the modules
 * in an order that leaves other constants undefined; a test compares them.
 */
export const EXAMPLE_DAYS = 28;
/**
 * Days kept with their error counts: as far back as `errorIsRising` looks, which
 * is the longest interval between Target Checks and the profile's window before it.
 */
export const COUNT_DAYS = 8 * 7 + EXAMPLE_DAYS;
/** Days kept at all, with their totals (for a streak); older ones are only in the day files. */
export const KEPT_DAYS = 366;

/**
 * The current state derived from all stored records. Rewritten on every write
 * and always rebuildable from the records (`deriveState` says what it must be,
 * recount.ts gets there in small steps). A day knows which
 * records it has counted, so none counts twice. Its size does not grow with the
 * years: every request reads it, and the free plan gives a request 10 ms of
 * CPU. The Error Profile is computed from the days' item counts
 * (`errorProfile`). Diagnoses are listed from their own records; Targets
 * and settings are carried over on a rebuild, since they are decisions made
 * over time. Later tickets add schedules.
 */
export interface LearnerState {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** The Error Catalogue version the item counts were detected with; another version means a recount. */
  catalogueVersion: number;
  /** By UTC day, `YYYY-MM-DD`; the last KEPT_DAYS only. */
  days: Record<string, DaySummary>;
  /** Every Pronunciation Diagnosis, oldest first. */
  diagnoses: DiagnosisSummary[];
  targets: Targets;
  settings: Settings;
  /** What still has to be counted again; absent when nothing is. See recount.ts. */
  recount?: Recount;
}

/**
 * The part of a state still to be counted from the records, e.g. after the Error
 * Catalogue changed. It is done a step at a time, because all of it takes far
 * longer than the 10 ms of CPU a request gets. Until a day or a diagnosis has had
 * its turn, the state keeps the old numbers for it, if there are any.
 */
export interface Recount {
  /** Days to count, newest first. */
  days: string[];
  /** Ids of diagnoses to read and measure; these come before the days. */
  diagnoses: string[];
  /** How far the first of `days` is, when its file is too long for one step: lines read, and what they add up to. */
  part: { lines: number; summary: DaySummary } | null;
  /** Attempts added to days still to be counted. It makes a step that read the day file before they were in it conflict. */
  added: number;
}

/** What a rebuild keeps besides the Attempts: it cannot be recomputed from them. */
export type CarriedState = Partial<Pick<LearnerState, "diagnoses" | "targets" | "settings">>;

export interface AzureUsage {
  month: string;
  seconds: number;
  limitSeconds: number;
}

export function emptyState(learnerId: string, catalogue: Catalogue): LearnerState {
  return {
    learnerId,
    schemaVersion: SCHEMA_VERSION,
    catalogueVersion: catalogue.version,
    days: {},
    diagnoses: [],
    targets: noTargets(),
    settings: defaultSettings(),
  };
}

/** A day summarised from all of its records. */
export function summarizeDay(records: readonly AttemptRecord[], catalogue: Catalogue): DaySummary {
  let audioSeconds = 0;
  let lastAt = "";
  for (const record of records) {
    audioSeconds += record.audioSeconds;
    if (record.createdAt > lastAt) lastAt = record.createdAt;
  }
  const natural = records
    .filter((r) => PROFILE_ACTIVITIES.includes(r.activity))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const items = addDetections(
    natural.map((r) => detectErrors(catalogue, r.attempt, r.annotations ? { annotations: r.annotations } : {})),
  );
  return { attempts: records.length, audioSeconds: round(audioSeconds), lastAt, items, ids: records.map((r) => r.id).sort() };
}

/**
 * The days with only what is still used of each, counted back from the newest
 * one: examples for EXAMPLE_DAYS, error counts for COUNT_DAYS, then the totals up to
 * KEPT_DAYS. Everything left out is still in the day files. Pure.
 */
export function compactDays(days: LearnerState["days"]): LearnerState["days"] {
  const newest = Object.keys(days).reduce((a, b) => (b > a ? b : a), "");
  if (newest === "") return days;
  const before = (n: number) => dayOf(new Date(Date.parse(`${newest}T00:00:00Z`) - n * 86_400_000));
  const examplesFrom = before(EXAMPLE_DAYS - 1);
  const countsFrom = before(COUNT_DAYS);
  const keptFrom = before(KEPT_DAYS - 1);
  return Object.fromEntries(
    Object.entries(days).flatMap(([day, summary]) => {
      if (day < keptFrom) return [];
      if (day === newest) return [[day, summary]];
      const { ids: _, ...rest } = summary;
      if (day >= examplesFrom) return [[day, rest]];
      return [[day, { ...rest, items: day < countsFrom ? {} : withoutExamples(rest.items) }]];
    }),
  );
}

function withoutExamples(items: Detections): Detections {
  return Object.fromEntries(Object.entries(items).map(([code, { errors, opportunities }]) => [code, { errors, opportunities, examples: [] }]));
}

/**
 * The state with one day replaced by the summary of all of that day's records
 * (the whole day file, not only new records). Pure: the old state is not changed.
 */
export function withDay(
  state: LearnerState,
  day: string,
  records: readonly AttemptRecord[],
  catalogue: Catalogue,
): LearnerState {
  if (state.catalogueVersion !== catalogue.version) {
    throw new Error(`State counted with Error Catalogue v${state.catalogueVersion}, not v${catalogue.version}: rebuild it`);
  }
  const days = { ...state.days };
  if (records.length === 0) delete days[day];
  else days[day] = summarizeDay(records, catalogue);
  return { ...state, days: compactDays(days) };
}

/**
 * The state with new records of a day added to what it has counted. Records it
 * has already counted are left out. Null when the day does not say which ones
 * it has counted (stored before that was kept, or no longer the newest day):
 * then `withDay` counts the whole day file. Pure.
 */
export function withRecords(state: LearnerState, day: string, records: readonly AttemptRecord[], catalogue: Catalogue): LearnerState | null {
  const before = state.days[day];
  if (!before) return withDay(state, day, records, catalogue);
  if (!before.ids) return null;
  const counted = new Set(before.ids);
  const added = records.filter((r) => !counted.has(r.id));
  if (added.length === 0) return state;
  const sum = addSummaries(before, summarizeDay(added, catalogue));
  return { ...state, days: compactDays({ ...state.days, [day]: sum }) };
}

/** Two parts of one day as one summary; both know their ids. */
export function addSummaries(a: DaySummary, b: DaySummary): DaySummary {
  return {
    attempts: a.attempts + b.attempts,
    audioSeconds: round(a.audioSeconds + b.audioSeconds),
    lastAt: b.lastAt > a.lastAt ? b.lastAt : a.lastAt,
    items: addDetections([a.items, b.items]),
    ids: [...(a.ids ?? []), ...(b.ids ?? [])].sort(),
  };
}

/** The state rebuilt from every stored record, in any order, with what the rebuild carries over. */
export function deriveState(
  learnerId: string,
  records: readonly AttemptRecord[],
  catalogue: Catalogue,
  carried: CarriedState = {},
): LearnerState {
  const byDay = new Map<string, AttemptRecord[]>();
  for (const record of records) {
    const day = dayOf(record.createdAt);
    byDay.set(day, [...(byDay.get(day) ?? []), record]);
  }
  let state: LearnerState = { ...emptyState(learnerId, catalogue), ...carried };
  state.diagnoses = sortDiagnoses(state.diagnoses);
  for (const [day, dayRecords] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
    state = withDay(state, day, dayRecords, catalogue);
  }
  return state;
}

/** The state with this diagnosis added or replaced (by id). Pure. */
export function withDiagnosis(state: LearnerState, summary: DiagnosisSummary): LearnerState {
  return { ...state, diagnoses: sortDiagnoses([...state.diagnoses.filter((d) => d.id !== summary.id), summary]) };
}

function sortDiagnoses(list: readonly DiagnosisSummary[]): DiagnosisSummary[] {
  return [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** All stored Attempts. */
export function attemptCount(state: LearnerState): number {
  return Object.values(state.days).reduce((sum, d) => sum + d.attempts, 0);
}

/** Azure audio used in the month of `now`, against the F0 allowance. */
export function azureUsage(state: LearnerState, now: Date): AzureUsage {
  const month = monthOf(now);
  const seconds = Object.entries(state.days)
    .filter(([day]) => day.startsWith(month))
    .reduce((sum, [, d]) => sum + d.audioSeconds, 0);
  return { month, seconds: round(seconds), limitSeconds: AZURE_F0_MONTHLY_SECONDS };
}

/**
 * Reads a stored state document; null if it is not one this version understands,
 * so the caller starts it again from the records. One counted with another
 * catalogue version keeps its numbers, for the items there still are, and
 * `recount` says what to count again.
 */
export function parseState(value: unknown, catalogue: Catalogue): LearnerState | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Partial<LearnerState>;
  if (v.schemaVersion !== SCHEMA_VERSION || typeof v.learnerId !== "string") return null;
  if (!isCount(v.catalogueVersion)) return null;
  const current = v.catalogueVersion === catalogue.version;
  if (typeof v.days !== "object" || v.days === null || Array.isArray(v.days)) return null;
  const codes = new Set(catalogue.items.map((i) => i.code));
  const days: LearnerState["days"] = {};
  for (const [day, d] of Object.entries(v.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || typeof d !== "object" || d === null) return null;
    if (!isCount(d.attempts) || !isSeconds(d.audioSeconds) || typeof d.lastAt !== "string") return null;
    const items = current ? d.items : knownItems(d.items, codes);
    if (!isDetections(items, codes)) return null;
    if (d.ids !== undefined && !(Array.isArray(d.ids) && d.ids.length === d.attempts && d.ids.every((id) => typeof id === "string"))) return null;
    days[day] = current ? d : { ...d, items };
  }
  const stored = v.recount === undefined ? null : parseRecount(v.recount, codes);
  if (v.recount !== undefined && !stored && current) return null;
  const carried = carriedFrom(value, catalogue);
  // Completed before results were kept with the diagnosis, or measured with another catalogue.
  const stale = carried.diagnoses.filter((d) => d.completedAt !== null && (!current || d.results === null)).map((d) => d.id);
  const again: Recount = {
    // What was left of an earlier recount is still to do, but not a day counted halfway with the other catalogue.
    days: current ? (stored?.days ?? []) : newestFirst([...(stored?.days ?? []), ...daysWithCounts(days)]),
    diagnoses: [...new Set([...(stored?.diagnoses ?? []), ...stale])],
    part: current ? (stored?.part ?? null) : null,
    added: stored?.added ?? 0,
  };
  return {
    learnerId: v.learnerId,
    schemaVersion: SCHEMA_VERSION,
    catalogueVersion: catalogue.version,
    days,
    ...carried,
    ...(again.days.length + again.diagnoses.length > 0 ? { recount: again } : {}),
  };
}

/** Days whose error counts are kept: the totals of older ones do not depend on the catalogue. */
function daysWithCounts(days: LearnerState["days"]): string[] {
  const newest = newestFirst(Object.keys(days))[0];
  if (newest === undefined) return [];
  const from = dayOf(new Date(Date.parse(`${newest}T00:00:00Z`) - COUNT_DAYS * 86_400_000));
  return Object.keys(days).filter((day) => day >= from);
}

/** Each day once, the newest first. */
export function newestFirst(days: readonly string[]): string[] {
  return [...new Set(days)].sort().reverse();
}

/** The counts of the items that are still in the catalogue. */
function knownItems(items: unknown, codes: ReadonlySet<string>): Detections {
  if (typeof items !== "object" || items === null) return {};
  return Object.fromEntries(Object.entries(items as Detections).filter(([code]) => codes.has(code)));
}

function parseRecount(value: unknown, codes: ReadonlySet<string>): Recount | null {
  if (typeof value !== "object" || value === null) return null;
  const { days, diagnoses, part, added } = value as Partial<Recount>;
  const texts = (list: unknown): list is string[] => Array.isArray(list) && list.every((t) => typeof t === "string");
  if (!texts(days) || !days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) || !texts(diagnoses) || !isCount(added)) return null;
  if (part !== null) {
    const s = part?.summary;
    if (!isCount(part?.lines) || !s || !isCount(s.attempts) || !isSeconds(s.audioSeconds) || typeof s.lastAt !== "string") return null;
    if (!isDetections(s.items, codes) || !texts(s.ids) || s.ids.length !== s.attempts) return null;
  }
  return { days, diagnoses, part: part ?? null, added: added! };
}

/**
 * Diagnoses, Targets and settings from a stored state document. A state written
 * before they existed has none: they start empty. A part that does not read is
 * dropped (a diagnosis entry) or set to its default rather than losing the whole state.
 */
export function carriedFrom(value: unknown, catalogue: Catalogue): Required<CarriedState> {
  const v = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const diagnoses = Array.isArray(v.diagnoses) ? v.diagnoses.flatMap((d) => parseDiagnosisSummary(d) ?? []) : [];
  // An opt-out outlives settings that do not read otherwise (e.g. a threshold of a removed item).
  const optedOut = ((v.settings ?? {}) as { keepRecordings?: unknown }).keepRecordings === false;
  return {
    diagnoses: sortDiagnoses(diagnoses),
    targets: (v.targets !== undefined && parseTargets(v.targets, catalogue)) || noTargets(),
    settings: (v.settings !== undefined && parseSettings(v.settings, catalogue)) || { ...defaultSettings(), keepRecordings: !optedOut },
  };
}

function isDetections(value: unknown, codes: ReadonlySet<string>): value is Detections {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.entries(value).every(([code, d]: [string, unknown]) => {
    if (!codes.has(code) || typeof d !== "object" || d === null) return false;
    const { errors, opportunities, examples } = d as Record<string, unknown>;
    if (!isCount(errors) || !isCount(opportunities) || (errors as number) > (opportunities as number)) return false;
    return Array.isArray(examples) && examples.length <= MAX_EXAMPLES && examples.every(isExample);
  });
}

function isExample(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.text === "string" &&
    typeof e.expected === "string" &&
    (e.heard === null || typeof e.heard === "string") &&
    (e.score === null || typeof e.score === "number")
  );
}

function isCount(n: unknown): boolean {
  return typeof n === "number" && Number.isInteger(n) && n >= 0;
}

function isSeconds(n: unknown): boolean {
  return typeof n === "number" && Number.isFinite(n) && n >= 0;
}

/** Two decimals, so adding seconds does not pile up float noise in the stored file. */
function round(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---- Strict readers ----

const ERROR_TYPES: readonly WordErrorType[] = [
  "None",
  "Omission",
  "Insertion",
  "Mispronunciation",
  "UnexpectedBreak",
  "MissingBreak",
  "Monotone",
];
const SCORE_KEYS = ["pronunciation", "accuracy", "fluency", "completeness", "prosody"] as const;

function parseSubmission(value: unknown, path: string): AttemptSubmission {
  const raw = object(value, path, ["activity", "audioSeconds", "attempt"], ["annotations"]);
  const activity = oneOf(raw.activity, `${path}.activity`, ACTIVITIES);
  const audioSeconds = number(raw.audioSeconds, `${path}.audioSeconds`, 0, SUBMISSION_LIMITS.audioSeconds);
  const attempt = parseAttempt(raw.attempt, `${path}.attempt`);
  if (raw.annotations === undefined) return { activity, audioSeconds, attempt };
  const annotations = array(raw.annotations, `${path}.annotations`, SUBMISSION_LIMITS.annotations).map((a, i) =>
    oneOf(a, `${path}.annotations[${i}]`, PASSAGE_ANNOTATIONS),
  );
  return { activity, audioSeconds, attempt, annotations };
}

function parseAttempt(value: unknown, path: string): Attempt {
  const raw = object(value, path, ["schemaVersion", "referenceText", "recognizedText", "scores", "words"]);
  if (raw.schemaVersion !== SCHEMA_VERSION) throw new InvalidSubmission(`${path}.schemaVersion`, "is not supported");
  const scoresRaw = object(raw.scores, `${path}.scores`, SCORE_KEYS);
  const scores = {} as AttemptScores;
  for (const key of SCORE_KEYS) {
    const p = `${path}.scores.${key}`;
    if (key === "completeness" || key === "prosody") {
      scores[key] = scoresRaw[key] === null ? null : number(scoresRaw[key], p, 0, 100);
    } else {
      scores[key] = number(scoresRaw[key], p, 0, 100);
    }
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    referenceText: text(raw.referenceText, `${path}.referenceText`, SUBMISSION_LIMITS.textLength),
    recognizedText: text(raw.recognizedText, `${path}.recognizedText`, SUBMISSION_LIMITS.textLength),
    scores,
    words: array(raw.words, `${path}.words`, SUBMISSION_LIMITS.words).map((w, i) => parseWord(w, `${path}.words[${i}]`)),
  };
}

function parseWord(value: unknown, path: string): WordScore {
  const raw = object(value, path, ["word", "accuracy", "errorType", "phonemes"]);
  return {
    word: text(raw.word, `${path}.word`, SUBMISSION_LIMITS.tokenLength),
    accuracy: number(raw.accuracy, `${path}.accuracy`, 0, 100),
    errorType: oneOf(raw.errorType, `${path}.errorType`, ERROR_TYPES),
    phonemes: array(raw.phonemes, `${path}.phonemes`, SUBMISSION_LIMITS.phonemesPerWord).map((p, i) =>
      parsePhoneme(p, `${path}.phonemes[${i}]`),
    ),
  };
}

function parsePhoneme(value: unknown, path: string): PhonemeScore {
  const raw = object(value, path, ["phoneme", "accuracy", "alternatives"]);
  return {
    phoneme: text(raw.phoneme, `${path}.phoneme`, 8),
    accuracy: number(raw.accuracy, `${path}.accuracy`, 0, 100),
    alternatives: array(raw.alternatives, `${path}.alternatives`, SUBMISSION_LIMITS.alternativesPerPhoneme).map(
      (a, i) => parseAlternative(a, `${path}.alternatives[${i}]`),
    ),
  };
}

function parseAlternative(value: unknown, path: string): PhonemeAlternative {
  const raw = object(value, path, ["phoneme", "score"]);
  return { phoneme: text(raw.phoneme, `${path}.phoneme`, 8), score: number(raw.score, `${path}.score`, 0, 100) };
}

export function object(
  value: unknown,
  path: string,
  keys: readonly string[],
  optional: readonly string[] = [],
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new InvalidSubmission(path, "is not an object");
  }
  const allowed = new Set([...keys, ...optional]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) throw new InvalidSubmission(`${path}.${key}`, "is not allowed");
  }
  for (const key of keys) {
    if (!(key in value)) throw new InvalidSubmission(`${path}.${key}`, "is missing");
  }
  return value as Record<string, unknown>;
}

function array(value: unknown, path: string, max: number): unknown[] {
  if (!Array.isArray(value)) throw new InvalidSubmission(path, "is not a list");
  if (value.length > max) throw new InvalidSubmission(path, `has more than ${max} items`);
  return value;
}

export function text(value: unknown, path: string, max: number): string {
  if (typeof value !== "string") throw new InvalidSubmission(path, "is not text");
  if (value.length > max) throw new InvalidSubmission(path, `is longer than ${max}`);
  return value;
}

export function number(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new InvalidSubmission(path, `is not a number from ${min} to ${max}`);
  }
  return value;
}

export function oneOf<T extends string>(value: unknown, path: string, options: readonly T[]): T {
  if (typeof value !== "string" || !(options as readonly string[]).includes(value)) {
    throw new InvalidSubmission(path, `is not one of ${options.join(", ")}`);
  }
  return value as T;
}
