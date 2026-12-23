// The report of a Skills Audit. Everything that can be counted is counted here;
// Claude gets the facts, writes the words around them, and picks the next
// Targets from the candidates it is given.
import { auditLevels, latestExternal, phonologyLevels, type AuditLevels, type AuditRecord, type AuditSkill, type AuditSummary, type ExternalResult, type LearnerAudits, type PhonologyLevels, AUDIT_SKILLS, EXTERNAL_TESTS } from "./audit";
import { levelFromEfSet } from "./cefr";
import { catalogueItem, type Catalogue } from "./content/catalogue";
import type { GrammarCatalogue } from "./content/grammar";
import type { Effectiveness } from "./effectiveness";
import type { ErrorProfile } from "./error-profile";
import type { GrammarProfile } from "./grammar";
import { queueGrammarTargets, selectGrammarTargets, type LearnerGrammarTargets } from "./grammar-practice";
import { InvalidSubmission } from "./records";
import { queueTargets, THRESHOLD_RANGE, thresholdFor, type Settings, type Targets } from "./targets";
import { readFields } from "./transcript";

/** New Targets a report picks: 2–3, fewer only when the profile has fewer. */
export const REPORT_TARGETS = { min: 2, max: 3 } as const;
export const REPORT_GRAMMAR_TARGETS = { min: 1, max: 2 } as const;
/** Items of each profile the report shows and Claude picks from. */
const PROFILE_ITEMS = 8;

/** One item of the Error Profile or the Grammar Profile, as it was at the audit. */
export interface ReportItem {
  code: string;
  title: string;
  errors: number;
  opportunities: number;
  /** One of the latest errors, as text. */
  example?: string;
}

/** Why a promotion threshold may not fit, from the calibration data. */
export interface ThresholdEvidence {
  code: string;
  title: string;
  threshold: number;
  /** `stuck`: not promoted for weeks, so it may be too high; `relapsed`: a Target Check failed after the ladder, so it may be too low. */
  kind: "stuck" | "relapsed";
  /** The latest session scores on the rung, oldest first; for `relapsed` the failed checks' scores. */
  scores: number[];
}

/** What the Reading Room counted; indicative only. */
export interface ReportReading {
  week: { seconds: number; words: number };
  total: { seconds: number; words: number };
  checks: { count: number; correct: number; total: number };
}

/** What the report rests on, counted by the app. */
export interface ReportFacts {
  levels: AuditLevels;
  phonology: PhonologyLevels;
  /** The latest result of each test taken elsewhere. */
  external: ExternalResult[];
  previous: AuditSummary | null;
  errorProfile: ReportItem[];
  grammarProfile: ReportItem[];
  effectiveness: Effectiveness;
  /** Null when nothing was read. */
  reading: ReportReading | null;
}

export interface ReportPick {
  code: string;
  title: string;
  /** In Polish. */
  reason: string;
}

export interface ThresholdProposal extends ReportPick {
  from: number;
  to: number;
}

/** What Claude wrote; all in Polish. */
export interface ReportText {
  summary: string;
  skills: Record<AuditSkill, { comment: string; suggestion: string }>;
  phonology: string;
  effectiveness: string;
  targets: ReportPick[];
  grammarTargets: ReportPick[];
  thresholds: ThresholdProposal[];
}

export interface AuditReport extends ReportFacts {
  at: string;
  promptVersion: number;
  model: string;
  text: ReportText;
}

/** What Claude can choose from. */
export interface ReportChoices {
  targets: ReportItem[];
  grammarTargets: ReportItem[];
  thresholds: ThresholdEvidence[];
}

// ---- Facts ----

export function reportFacts(input: {
  record: AuditRecord;
  audits: LearnerAudits;
  profile: ErrorProfile;
  grammar: GrammarProfile;
  effectiveness: Effectiveness;
  reading: ReportReading | null;
}): ReportFacts {
  const { record, audits, profile, grammar, effectiveness, reading } = input;
  return {
    levels: auditLevels(record),
    phonology: phonologyLevels(record),
    external: EXTERNAL_TESTS.flatMap((test) => latestExternal(audits, test) ?? []),
    previous: audits.audits.filter((a) => a.completedAt !== null && a.id !== record.id).at(-1) ?? null,
    errorProfile: soundItems(profile).slice(0, PROFILE_ITEMS),
    grammarProfile: grammarItems(grammar).slice(0, PROFILE_ITEMS),
    effectiveness,
    reading: reading && (reading.total.words > 0 || reading.checks.count > 0) ? reading : null,
  };
}

function soundItems(profile: ErrorProfile): ReportItem[] {
  return [...profile.hard, ...profile.indicative]
    .filter((e) => e.weight !== null && e.errors > 0)
    .sort((a, b) => b.weight! - a.weight!)
    .map(({ code, title, errors, opportunities, examples }) => {
      const word = examples.at(-1)?.text;
      return { code, title, errors, opportunities, ...(word ? { example: word } : {}) };
    });
}

function grammarItems(profile: GrammarProfile): ReportItem[] {
  return profile.entries
    .filter((e) => e.weight !== null && e.errors > 0)
    .map(({ code, title, errors, opportunities, examples }) => {
      const last = examples.at(-1);
      return { code, title, errors, opportunities, ...(last ? { example: `${last.sentence} → ${last.corrected}` } : {}) };
    });
}

/** The items a report can pick: measured errors that are not practised, finished or coming back already. */
export function reportChoices(input: { catalogue: Catalogue; profile: ErrorProfile; targets: Targets; settings: Settings; grammar: GrammarProfile; grammarTargets: LearnerGrammarTargets; now: Date }): ReportChoices {
  const { targets, grammarTargets } = input;
  const codes = (list: readonly { code: string }[]) => list.map((t) => t.code);
  const parked = new Set([...codes(targets.active.filter((t) => t.practised > 0 || t.open || t.demoted)), ...codes(targets.demoted), ...codes(targets.consolidating), ...codes(targets.mastered)]);
  const parkedGrammar = new Set([
    ...codes(grammarTargets.active.filter((t) => t.sessions.length > 0 || t.demoted)),
    ...codes([...grammarTargets.waiting, ...grammarTargets.demoted, ...grammarTargets.consolidating, ...grammarTargets.mastered]),
  ]);
  return {
    targets: soundItems(input.profile).filter((i) => !parked.has(i.code)).slice(0, PROFILE_ITEMS),
    grammarTargets: grammarItems(input.grammar).filter((i) => !parkedGrammar.has(i.code)).slice(0, PROFILE_ITEMS),
    thresholds: thresholdEvidence(input.catalogue, targets, input.settings, input.now),
  };
}

/** A Target is stuck when it has not been promoted for this long, with at least MIN_STUCK_SESSIONS on its rung. */
const STUCK_DAYS = 14;
const MIN_STUCK_SESSIONS = 4;
const KEPT_SCORES = 6;

/** The items whose threshold the calibration data puts in doubt. */
export function thresholdEvidence(catalogue: Catalogue, targets: Targets, settings: Settings, now: Date): ThresholdEvidence[] {
  const evidence = (code: string, kind: ThresholdEvidence["kind"], scores: (number | null)[]): ThresholdEvidence[] => {
    const known = scores.filter((s) => s !== null).slice(-KEPT_SCORES).map(Math.round);
    return known.length === 0 ? [] : [{ code, title: catalogueItem(catalogue, code).title, threshold: thresholdFor(settings, code), kind, scores: known }];
  };
  const stuck = targets.active.flatMap((t) => {
    const onRung = t.sessions.filter((s) => s.rung === t.rung);
    const since = onRung[0] ? now.getTime() - Date.parse(onRung[0].at) : 0;
    return onRung.length >= MIN_STUCK_SESSIONS && since >= STUCK_DAYS * 86_400_000 ? evidence(t.code, "stuck", onRung.map((s) => s.score)) : [];
  });
  const taken = new Set(stuck.map((e) => e.code));
  const failed = [...new Set(targets.checks.filter((c) => !c.passed && c.from !== "active").map((c) => c.code))].filter((code) => !taken.has(code));
  return [...stuck, ...failed.flatMap((code) => evidence(code, "relapsed", targets.checks.filter((c) => c.code === code && !c.passed).map((c) => c.score)))];
}

/** The most one report moves a threshold by. */
export const MAX_THRESHOLD_CHANGE = 10;

/** Whether a proposal follows from its evidence: down for a stuck Target, up for a relapsed one, not far, in the allowed range. */
function fitsEvidence({ kind, threshold }: ThresholdEvidence, to: number): boolean {
  const change = kind === "stuck" ? threshold - to : to - threshold;
  return Number.isInteger(to) && change > 0 && change <= MAX_THRESHOLD_CHANGE && to >= THRESHOLD_RANGE.min && to <= THRESHOLD_RANGE.max;
}

// ---- Claude's part ----

const LIMITS = { summary: 2500, comment: 900 } as const;
const TEXT = { type: "string" };
const object = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
/** An empty enum is not allowed, so with nothing to pick from any string is, and all are dropped. */
const picks = (codes: readonly string[], more: Record<string, unknown> = {}) => ({
  type: "array",
  items: object({ code: codes.length > 0 ? { type: "string", enum: [...codes] } : TEXT, ...more, reason: TEXT }),
});

export function auditReportSchema(choices: ReportChoices): Record<string, unknown> {
  const codes = (list: readonly { code: string }[]) => list.map((i) => i.code);
  return object({
    summary: TEXT,
    skills: object(Object.fromEntries(AUDIT_SKILLS.map((s) => [s, object({ comment: TEXT, suggestion: TEXT })]))),
    phonology: TEXT,
    effectiveness: TEXT,
    targets: picks(codes(choices.targets)),
    grammarTargets: picks(codes(choices.grammarTargets)),
    thresholds: picks(codes(choices.thresholds), { to: { type: "integer" } }),
  });
}

/**
 * Claude's report; null if a text is missing. Picks that were not offered are
 * dropped, and the list is filled up with the next candidates by priority when
 * fewer than the minimum are left. A threshold proposal that goes against its
 * evidence is dropped.
 */
export function readAuditReport(value: unknown, choices: ReportChoices): ReportText | null {
  if (!isRecord(value) || !isRecord(value.skills)) return null;
  const { summary, phonology, effectiveness, skills } = value;
  if (!isText(summary, LIMITS.summary) || !isText(phonology, LIMITS.comment) || !isText(effectiveness, LIMITS.comment)) return null;
  const comments: Partial<ReportText["skills"]> = {};
  for (const skill of AUDIT_SKILLS) {
    const s = skills[skill];
    if (!isRecord(s) || !isText(s.comment, LIMITS.comment) || !isText(s.suggestion, LIMITS.comment)) return null;
    comments[skill] = { comment: s.comment.trim(), suggestion: s.suggestion.trim() };
  }
  const chosen = <T extends { code: string; title: string }, R extends ReportPick>(list: unknown, offered: readonly T[], read: (raw: Record<string, unknown>, item: T, pick: ReportPick) => R | null): R[] => {
    const seen = new Set<string>();
    return (Array.isArray(list) ? list : []).flatMap((raw: unknown) => {
      const item = isRecord(raw) ? offered.find((o) => o.code === raw.code) : undefined;
      if (!isRecord(raw) || !item || seen.has(item.code) || !isText(raw.reason, LIMITS.comment)) return [];
      const picked = read(raw, item, { code: item.code, title: item.title, reason: raw.reason.trim() });
      if (picked) seen.add(item.code);
      return picked ? [picked] : [];
    });
  };
  const targets = (list: unknown, offered: readonly ReportItem[], { min, max }: { min: number; max: number }): ReportPick[] => {
    const own = chosen(list, offered, (_, __, pick) => pick).slice(0, max);
    const rest = offered.filter((o) => !own.some((p) => p.code === o.code)).slice(0, Math.max(0, min - own.length));
    return [...own, ...rest.map(({ code, title, errors, opportunities }) => ({ code, title, reason: `Kolejny w profilu. Błędy: ${errors}, okazje: ${opportunities}.` }))];
  };
  return {
    summary: summary.trim(),
    skills: comments as ReportText["skills"],
    phonology: phonology.trim(),
    effectiveness: effectiveness.trim(),
    targets: targets(value.targets, choices.targets, REPORT_TARGETS),
    grammarTargets: targets(value.grammarTargets, choices.grammarTargets, REPORT_GRAMMAR_TARGETS),
    thresholds: chosen(value.thresholds, choices.thresholds, ({ to }, item, pick) => (typeof to === "number" && fitsEvidence(item, to) ? { ...pick, from: item.threshold, to } : null)),
  };
}

/** The facts and the choices as text for the prompt. */
export function reportPrompt(facts: ReportFacts, choices: ReportChoices): string {
  const external = facts.external.map((e) =>
    e.test === "ef-set"
      ? { test: "EF SET", on: e.at.slice(0, 10), score: e.score, level: levelFromEfSet(e.score), reading: e.reading, listening: e.listening }
      : { test: "Vocabulary Size Test", on: e.at.slice(0, 10), wordFamilies: e.score },
  );
  const section = (title: string, value: unknown) => `${title}:\n${JSON.stringify(value)}`;
  return [
    section("CEFR levels of this audit", facts.levels),
    section("Phonological control", facts.phonology),
    section("Tests taken elsewhere", external),
    section("The previous audit", facts.previous && { on: facts.previous.completedAt!.slice(0, 10), levels: facts.previous.levels }),
    section("Error Profile, pronunciation, last 4 weeks", facts.errorProfile),
    section("Grammar Profile, last 4 weeks", facts.grammarProfile),
    section("Effectiveness Criterion", facts.effectiveness),
    section("Reading Room, indicative only", facts.reading),
    section("Candidates for new Targets", choices.targets),
    section("Candidates for new Grammar Targets", choices.grammarTargets),
    section("Promotion thresholds in doubt", choices.thresholds),
  ].join("\n\n");
}

// ---- Applying it ----

/** The state's Targets with the report's in the queue; free places are filled when the state is refreshed. */
export function applyReportTargets(targets: Targets, report: AuditReport): Targets {
  return queueTargets(targets, report.text.targets.map((t) => t.code));
}

export function applyReportGrammarTargets(targets: LearnerGrammarTargets, report: AuditReport, profile: GrammarProfile, now: Date): LearnerGrammarTargets {
  return selectGrammarTargets(queueGrammarTargets(targets, report.text.grammarTargets.map((t) => t.code)), profile, now);
}

/** Reads `POST /thresholds`: `{ code, threshold }`. Throws InvalidSubmission. */
export function parseThreshold(body: unknown, catalogue: Catalogue): { code: string; threshold: number } {
  const { code, threshold } = readFields(body, "body", ["code", "threshold"]);
  if (typeof code !== "string" || !catalogue.items.some((i) => i.code === code)) throw new InvalidSubmission("code", "is not an Error Catalogue code");
  if (typeof threshold !== "number" || !Number.isInteger(threshold) || threshold < THRESHOLD_RANGE.min || threshold > THRESHOLD_RANGE.max) {
    throw new InvalidSubmission("threshold", `must be a whole number from ${THRESHOLD_RANGE.min} to ${THRESHOLD_RANGE.max}`);
  }
  return { code, threshold };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.trim() !== "" && value.length <= max;
