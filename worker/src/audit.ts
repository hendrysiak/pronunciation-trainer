// What Claude does in a Skills Audit; the core checks all of it. Haiku writes
// the questions of the adaptive probes and, without the key, answers them
// again, so that an unfair question never reaches the Learner. Sonnet judges
// the speaking and writing tasks by the rubrics and writes the report.
import {
  agreedItems,
  auditReportSchema,
  hasText,
  JUDGED_CRITERIA,
  probeCheckSchema,
  probeItemsSchema,
  PROBE_SIZE,
  readAuditReport,
  readProbeDraft,
  readSpeakingScore,
  readWritingScore,
  reportPrompt,
  speakingScoreSchema,
  WRITING_CRITERIA,
  writingScoreSchema,
  type GrammarCatalogue,
  type ProbeDraft,
  type ProbeItem,
  type ProbeLevel,
  type ProbeSkill,
  type ProbeStage,
  type ReportChoices,
  type ReportFacts,
  type ReportText,
  type Rubrics,
  type SpeakingResult,
  type SpeakingSubmission,
  type SpeakingTask,
  type WritingResult,
  type WritingTask,
} from "@pronunciation-trainer/core";
import type { Prompt } from "./fresh-passages";
import { LlmError, type Llm } from "./llm";

/** The versioned prompt for the questions of a probe. */
export interface ProbePrompt extends Prompt {
  /** Added for each skill. */
  skills: Record<ProbeSkill, string[]>;
  /** What the texts can be about. */
  topics: string[];
}

export interface AuditPrompts {
  items: ProbePrompt;
  check: Prompt;
  speaking: Prompt;
  writing: Prompt;
  report: Prompt;
}

/** Asked for beyond what a set needs, because some are rejected. */
const SPARE_ITEMS = 2;

const bullets = (lines: readonly string[]) => lines.map((line) => `- ${line}`);

/**
 * One set of questions at a level. Questions that break the rules or that the
 * second look answers differently are dropped; with too few left it is tried
 * once more, with a new text where there is one.
 */
export async function writeProbeStage(input: {
  llm: Llm;
  prompts: Pick<AuditPrompts, "items" | "check">;
  rubric: Rubrics["probes"];
  catalogue: GrammarCatalogue;
  skill: ProbeSkill;
  level: ProbeLevel;
  /** The sets asked before in this probe, so that nothing comes twice. */
  earlier: readonly ProbeStage[];
  now: Date;
  signal: AbortSignal;
  /** From 0 up to 1, like Math.random. */
  random?: () => number;
}): Promise<ProbeStage> {
  const { llm, prompts, rubric, catalogue, skill, level, earlier, signal, random = Math.random } = input;
  const { items: prompt } = prompts;
  const { items: wanted, enough } = PROBE_SIZE[skill];
  const withText = hasText(skill);
  const topic = Math.floor(random() * prompt.topics.length);
  const known = earlier.flatMap((s) => (withText ? [s.title ?? ""] : s.items.map((i) => i.question)));
  let best: ProbeDraft = { title: null, text: null, items: [] };
  for (let tries = 0; tries < 2 && best.items.length < wanted; tries++) {
    // Questions without a text add up over the tries; a text comes with its own.
    const kept = withText ? [] : best.items;
    if (tries > 0 && withText && best.items.length >= enough) break;
    const avoid = [...known, ...kept.map((i) => i.question)];
    const answer = await llm.json({
      purpose: "audit",
      model: prompt.model,
      system: prompt.system,
      prompt: [
        ...bullets([...prompt.instructions, ...prompt.skills[skill]]),
        "",
        `The skill: ${skill}`,
        `The level: ${level}. ${rubric.criteria[skill][level]}`,
        `How many items: ${wanted - kept.length + SPARE_ITEMS}`,
        ...(withText ? [`The topic: ${prompt.topics[(topic + tries) % prompt.topics.length]}`] : []),
        ...(avoid.length > 0 ? [`Used already, do not repeat: ${avoid.join(" | ")}`] : []),
        ...(skill === "grammar" ? ["", "The catalogue items:", ...catalogue.items.map((i) => `- ${i.code}, ${i.title}`)] : []),
      ].join("\n"),
      schema: probeItemsSchema(skill, catalogue),
      maxTokens: 8000,
      signal,
    });
    const draft = readProbeDraft(answer, skill, catalogue);
    if (!draft || draft.items.length === 0) continue;
    const seen = new Set(avoid);
    const agreed = (await checkedItems(llm, prompts.check, draft, signal)).filter((i) => !seen.has(i.question));
    const items = [...kept, ...agreed].slice(0, wanted);
    if (items.length > best.items.length) best = { ...draft, items };
  }
  if (best.items.length < enough) throw new LlmError("unusable", `only ${best.items.length} ${skill} questions can be used`);
  return { level, ...best, answers: null, promptVersion: prompt.version, model: prompt.model, askedAt: input.now.toISOString(), answeredAt: null };
}

/** The questions that have one right answer also for someone who does not know the key. */
async function checkedItems(llm: Llm, prompt: Prompt, { text, items }: ProbeDraft, signal: AbortSignal): Promise<ProbeItem[]> {
  const answer = await llm.json({
    purpose: "audit",
    model: prompt.model,
    system: prompt.system,
    prompt: [
      ...bullets(prompt.instructions),
      ...(text === null ? [] : ["", "The text:", text]),
      ...items.flatMap(({ question, options }, i) => ["", `Item ${i + 1}: ${question}`, ...options.map((o, n) => `  ${n + 1}. ${o}`)]),
    ].join("\n"),
    schema: probeCheckSchema(),
    maxTokens: 4000,
    signal,
  });
  return agreedItems(answer, items) ?? [];
}

/** A rubric as lines, one level each. */
function rubricLines<C extends string>(criteria: readonly C[], rubric: Record<C, Record<string, string>>): string[] {
  return criteria.flatMap((c) => [`${c}:`, ...Object.entries(rubric[c]).map(([level, text]) => `  ${level}: ${text}`)]);
}

export async function scoreSpeaking(input: { llm: Llm; prompt: Prompt; rubric: Rubrics["speaking"]; task: SpeakingTask; said: SpeakingSubmission; signal: AbortSignal }): Promise<SpeakingResult["criteria"]> {
  const { llm, prompt, rubric, task, said } = input;
  const { pace } = said;
  const answer = await llm.json({
    purpose: "audit",
    model: prompt.model,
    system: prompt.system,
    prompt: [
      ...bullets(prompt.instructions),
      "",
      "The rubric:",
      ...rubricLines(JUDGED_CRITERIA, rubric.criteria),
      "",
      `The task: ${task.brief}`,
      pace
        ? `Measured: ${pace.words} words in ${pace.seconds} s of the learner's turns, ${pace.wordsPerMinute} words a minute, ${pace.pauses} pauses of at least half a second, ${pace.pauseSeconds} s in all.`
        : "Measured: too little speech for a pace.",
      "",
      "The conversation:",
      ...said.lines.map((l) => `${l.speaker === "partner" ? "Partner" : "Learner"}: ${l.text}`),
    ].join("\n"),
    schema: speakingScoreSchema(),
    maxTokens: 8000,
    effort: "medium",
    signal: input.signal,
  });
  const criteria = readSpeakingScore(answer, said.lines);
  if (!criteria) throw new LlmError("unusable", "the speaking score did not follow the schema");
  return criteria;
}

export async function scoreWriting(input: { llm: Llm; prompt: Prompt; rubric: Rubrics["writing"]; task: WritingTask; text: string; signal: AbortSignal }): Promise<Pick<WritingResult, "criteria" | "corrections">> {
  const { llm, prompt, rubric, task, text } = input;
  const answer = await llm.json({
    purpose: "audit",
    model: prompt.model,
    system: prompt.system,
    prompt: [
      ...bullets(prompt.instructions),
      "",
      "The rubric:",
      ...rubricLines(WRITING_CRITERIA, rubric.criteria),
      "",
      `The task: ${task.brief}`,
      ...bullets(task.points),
      "",
      "The learner's text:",
      text,
    ].join("\n"),
    schema: writingScoreSchema(),
    maxTokens: 8000,
    effort: "medium",
    signal: input.signal,
  });
  const score = readWritingScore(answer, text);
  if (!score) throw new LlmError("unusable", "the writing score did not follow the schema");
  return score;
}

export async function writeReport(input: { llm: Llm; prompt: Prompt; facts: ReportFacts; choices: ReportChoices; signal: AbortSignal }): Promise<ReportText> {
  const { llm, prompt, facts, choices } = input;
  const answer = await llm.json({
    purpose: "audit",
    model: prompt.model,
    system: prompt.system,
    prompt: [...bullets(prompt.instructions), "", reportPrompt(facts, choices)].join("\n"),
    schema: auditReportSchema(choices),
    maxTokens: 12_000,
    signal: input.signal,
  });
  const text = readAuditReport(answer, choices);
  if (!text) throw new LlmError("unusable", "the report did not follow the schema");
  return text;
}
