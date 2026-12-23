// What a Skills Audit asks for: the three speaking tasks, the writing task, and
// the rubrics they are scored with.
import { CEFR_LEVELS, PROBE_LEVELS, type CefrLevel, type ProbeLevel } from "../cefr";
import type { ScenarioText } from "./scenarios";
import { Reader } from "./reader";

/** The speaking tasks, in this order: an IT presentation with questions, an everyday role-play, a discussion defending an opinion. */
export const SPEAKING_TASKS = ["presentation", "role-play", "discussion"] as const;
export type SpeakingTaskKind = (typeof SPEAKING_TASKS)[number];

/** A talk with Claude as the partner, like a scenario. */
export interface SpeakingTask extends ScenarioText {
  id: string;
  kind: SpeakingTaskKind;
}

export interface WritingTask {
  id: string;
  kind: "email" | "note";
  title: string;
  /** What has happened and what to write. */
  brief: string;
  /** What the text must cover. */
  points: string[];
}

export interface AuditTasks {
  version: number;
  /** Several of each kind, used in turn. */
  speaking: SpeakingTask[];
  writing: WritingTask[];
}

/** Reads and validates the audit's tasks. Throws a ContentError listing every problem. */
export function loadAuditTasks(data: unknown): AuditTasks {
  const r = new Reader();
  const root = r.object(data, "tasks");
  r.noExtraKeys(root, ["version", "speaking", "writing"], "tasks");
  const ids = new Set<string>();
  const id = (o: Record<string, unknown>, path: string) => {
    const value = r.string(o.id, `${path}.id`);
    if (ids.has(value)) r.fail(`${path}.id`, `${value} is used twice`);
    ids.add(value);
    return value;
  };
  const speaking = r.array(root.speaking, "speaking", (v, path): SpeakingTask => {
    const o = r.object(v, path);
    r.noExtraKeys(o, ["id", "kind", "title", "brief", "partner", "opening"], path);
    return {
      id: id(o, path),
      kind: r.oneOf(o.kind, SPEAKING_TASKS, `${path}.kind`),
      title: r.string(o.title, `${path}.title`),
      brief: r.string(o.brief, `${path}.brief`),
      partner: r.string(o.partner, `${path}.partner`),
      opening: r.string(o.opening, `${path}.opening`),
    };
  });
  for (const kind of SPEAKING_TASKS) if (!speaking.some((t) => t.kind === kind)) r.fail("speaking", `has no ${kind}`);
  const writing = r.array(
    root.writing,
    "writing",
    (v, path): WritingTask => {
      const o = r.object(v, path);
      r.noExtraKeys(o, ["id", "kind", "title", "brief", "points"], path);
      return {
        id: id(o, path),
        kind: r.oneOf(o.kind, ["email", "note"], `${path}.kind`),
        title: r.string(o.title, `${path}.title`),
        brief: r.string(o.brief, `${path}.brief`),
        points: r.array(o.points, `${path}.points`, (p, at) => r.string(p, at), { minLength: 2 }),
      };
    },
    { minLength: 1 },
  );
  const version = r.number(root.version, "version", { integer: true, min: 1 });
  r.throwIfAny("The audit's tasks");
  return { version, speaking, writing };
}

/** What Claude judges in a speaking task. Pronunciation is left to Azure: Claude does not hear the Learner. */
export const JUDGED_CRITERIA = ["fluency", "vocabulary", "grammar", "interaction"] as const;
export const SPEAKING_CRITERIA = ["fluency", "vocabulary", "grammar", "pronunciation", "interaction"] as const;
export type SpeakingCriterion = (typeof SPEAKING_CRITERIA)[number];

export const WRITING_CRITERIA = ["content", "communication", "organisation", "language"] as const;
export type WritingCriterion = (typeof WRITING_CRITERIA)[number];

/** The skills measured with questions that get harder or easier. */
export const PROBE_SKILLS = ["listening", "reading", "grammar", "vocabulary"] as const;
export type ProbeSkill = (typeof PROBE_SKILLS)[number];

/** A rubric: for each criterion, what the Learner does at each level. */
export interface Rubric<C extends string, L extends string = CefrLevel> {
  version: number;
  /** Which scales it paraphrases. */
  source: string;
  criteria: Record<C, Record<L, string>>;
}

export type SpeakingRubric = Rubric<(typeof JUDGED_CRITERIA)[number]>;
export type WritingRubric = Rubric<WritingCriterion>;
/** What a question of each skill is like at each level. */
export type ProbeRubric = Rubric<ProbeSkill, ProbeLevel>;
export type PhonologyRubric = Rubric<"overall" | "articulation" | "prosody">;

/** Reads and validates a rubric. Throws a ContentError listing every problem. */
export function loadRubric<C extends string, L extends string>(data: unknown, criteria: readonly C[], levels: readonly L[], what: string): Rubric<C, L> {
  const r = new Reader();
  const root = r.object(data, "rubric");
  r.noExtraKeys(root, ["version", "source", "criteria"], "rubric");
  const all = r.object(root.criteria, "criteria");
  r.noExtraKeys(all, criteria, "criteria");
  const read = criteria.map((c) => {
    const o = r.object(all[c], `criteria.${c}`);
    r.noExtraKeys(o, levels, `criteria.${c}`);
    return [c, Object.fromEntries(levels.map((l) => [l, r.string(o[l], `criteria.${c}.${l}`)]))];
  });
  const rubric = { version: r.number(root.version, "version", { integer: true, min: 1 }), source: r.string(root.source, "source"), criteria: Object.fromEntries(read) };
  r.throwIfAny(what);
  return rubric as Rubric<C, L>;
}

export interface Rubrics {
  speaking: SpeakingRubric;
  writing: WritingRubric;
  probes: ProbeRubric;
}

export function loadRubrics(data: { speaking: unknown; writing: unknown; probes: unknown }): Rubrics {
  return {
    speaking: loadRubric(data.speaking, JUDGED_CRITERIA, CEFR_LEVELS, "The speaking rubric"),
    writing: loadRubric(data.writing, WRITING_CRITERIA, CEFR_LEVELS, "The writing rubric"),
    probes: loadRubric(data.probes, PROBE_SKILLS, PROBE_LEVELS, "The probe rubric"),
  };
}

/** The three scales of Phonological control; for the reader of a report, as Azure's scores give these levels. */
export function loadPhonologyRubric(data: unknown): PhonologyRubric {
  return loadRubric(data, ["overall", "articulation", "prosody"], CEFR_LEVELS, "The phonology rubric");
}
