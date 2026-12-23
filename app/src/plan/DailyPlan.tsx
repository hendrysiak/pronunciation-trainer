import {
  buildPlan,
  DEFAULT_PLAN_MINUTES,
  extraOffers,
  loadScenarios,
  PLAN_MINUTES,
  planProgress,
  scenarioQueue,
  sharedReviews,
  type ActiveTarget,
  type AzureUsage,
  type LearnerWords,
  type DueCheck,
  type ExtraOffer,
  type GrammarResponse,
  type GrammarTargetView,
  type PlanStep,
  type TargetView,
} from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import scenariosJson from "../../../content/scenarios.v1.json";
import type { SaveResult } from "../attempts";
import type { ReadingState } from "../reading/use-reading";
import { VocabularyRound } from "../vocabulary/VocabularyRound";
import type { VocabularyState } from "../vocabulary/use-vocabulary";
import type { WordListState } from "../words/use-words";
import { loadLibrary } from "../conversation/api";
import type { Batch } from "../conversation/outbox";
import { loadGrammar } from "../grammar/api";
import { GrammarPractice, type GrammarTask } from "../grammar/GrammarPractice";
import type { GrammarQueue } from "../grammar/queue";
import type { ModelVoice } from "../practice/model-voice";
import { Practice } from "../practice/Practice";
import { Round } from "../practice/Round";
import { TargetCheckStep } from "../practice/TargetCheckStep";
import { FocusStart } from "../range/FocusStart";
import type { TalkQueue } from "../range/TalkFeedback";
import type { LearnerRangeState } from "../range/use-range";
import type { PhrasesState } from "../phrases/use-phrases";
import { ExtraStep } from "../speaking/ExtraStep";
import type { SpeakingState } from "../speaking/use-speaking";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import { TargetStanding } from "../TargetsView";

const { scenarios: builtIn } = loadScenarios(scenariosJson);

/** How long the plan waits for the Learner's grammar before it goes without. */
const GRAMMAR_WAIT_MS = 5000;
const NO_ITEMS: readonly string[] = [];

type Outcome = "done" | "skipped";

/**
 * 'Start': asks for the time available, shows the plan for it and leads through
 * its steps. Every step is one of the exercises that can be picked by hand and
 * saves its own results, so skipping a step or stopping early loses nothing
 * that was done. Ends with where the Targets stand.
 */
export function DailyPlan(props: {
  targets: TargetView[];
  active: ActiveTarget[];
  /** Target Checks for today, the most overdue first. */
  checks: DueCheck[];
  /** The Word List, for the words due today. */
  words: WordListState;
  /** The Vocabulary List, whose due words share the day's limit with the Word List. */
  vocabulary: VocabularyState;
  onReview: (words: LearnerWords, usage: AzureUsage | null) => void;
  /** Called when the warm-up round is finished, not stopped. */
  onRound: () => void;
  range: LearnerRangeState;
  /** For the one speaking exercise after the conversation; what has not loaded is not suggested. */
  phrases: PhrasesState;
  speaking: SpeakingState;
  /** For a paragraph from the book being read. */
  reading: ReadingState;
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  save: (batch: Batch) => Promise<SaveResult>;
  /** Has Claude check the grammar of free speech. */
  analyse: GrammarQueue["add"];
  /** Takes the finished conversation to the analysis of phrases and structures. */
  talks: TalkQueue;
  onDone: () => void;
}) {
  const { targets: before, active, checks, words, vocabulary, onReview, onRound, range, phrases, speaking, reading, save, talks, onDone, ...exercise } = props;
  const t = strings.plan;
  const [targets, setTargets] = useState(before);
  const [minutes, setMinutes] = useState<number>(DEFAULT_PLAN_MINUTES);
  /** Fixed from the first step on: each review makes one less due. */
  const [startedWith, setStartedWith] = useState<{ words: number; vocabulary: number; extras: ExtraOffer[] } | null>(null);
  const due = startedWith ?? sharedReviews(words.stats, vocabulary.status === "loaded" ? vocabulary.stats : { due: 0, reviewedToday: 0 }, words.stats.reviewedToday);
  const offers = useMemo(
    () =>
      extraOffers({
        phrases: phrases.status === "loaded" ? phrases.listed : null,
        speaking: speaking.status === "loaded" ? speaking.speaking : null,
        reading: reading.reading,
        now: new Date(),
      }),
    [phrases.status, phrases.listed, speaking.status, speaking.speaking, reading.reading],
  );
  const extras = startedWith?.extras ?? offers;
  /** The Learner's grammar for the grammar step; without it the plan has none. */
  const [grammar, setGrammar] = useState<GrammarResponse | "loading" | null>("loading");
  const grammarStart = grammar === "loading" ? null : (grammar?.start ?? null);
  // They can come after the plan is shown, or not at all: they change only what the conversation carries.
  const focusItems = typeof range.range === "object" ? range.range.conversation : NO_ITEMS;
  const steps = useMemo(
    () => buildPlan({ targets: active, checks, words: due.words, vocabulary: due.vocabulary, grammar: grammarStart, focusItems, extras, minutes }),
    [active, checks, due.words, due.vocabulary, grammarStart, focusItems, extras, minutes],
  );
  /** How each step so far ended; the next one is at its length. */
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  /** How each finished check went, by code; the codes of Targets and Grammar Targets differ. */
  const [checked, setChecked] = useState<Record<string, keyof typeof t.checkResults>>({});
  const [stage, setStage] = useState<"choose" | "between" | "step" | "end">("choose");
  const [scenarios, setScenarios] = useState(() => scenarioQueue(builtIn, null, Math.random));
  const [scenarioIndex, setScenarioIndex] = useState(0);
  /** From the start of the conversation on, its scenario must not change. */
  const talking = useRef(false);
  const top = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    // Without the library the built-in scenarios do.
    void loadLibrary(exercise.apiUrl).then((r) => {
      if (live && !talking.current && r.kind === "ok") setScenarios(scenarioQueue(builtIn, r.body, Math.random));
    });
    return () => {
      live = false;
    };
  }, [exercise.apiUrl]);
  useEffect(() => {
    let live = true;
    // The plan must not change once it has started, so it waits for the answer, but not for long.
    const settle = (value: GrammarResponse | null) => live && setGrammar((old) => (old === "loading" ? value : old));
    const timer = setTimeout(() => settle(null), GRAMMAR_WAIT_MS);
    void loadGrammar(exercise.apiUrl).then((r) => settle(r.kind === "ok" ? r.body : null));
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [exercise.apiUrl]);
  useEffect(() => {
    if (stage !== "choose") top.current?.scrollIntoView({ block: "start" });
  }, [stage, outcomes.length]);

  const index = outcomes.length;
  const step = steps[index];
  const scenario = scenarios[scenarioIndex % scenarios.length]!;
  const viewOf = (code: string) => targets.find((v) => v.code === code);
  const grammarTarget = (code: string) => (grammar === "loading" ? undefined : grammar?.targets.find((v) => v.code === code));

  function startStep() {
    setStartedWith({ words: due.words, vocabulary: due.vocabulary, extras });
    talking.current = step?.kind === "conversation";
    setStage("step");
  }

  function finishStep(outcome: Outcome) {
    setOutcomes([...outcomes, outcome]);
    setStage(index + 1 < steps.length ? "between" : "end");
  }

  function title(s: PlanStep): string {
    if (s.kind === "check") return s.check.title;
    if (s.kind === "grammar") return t.grammar(s.start.kind === "check" ? s.start.check.title : (grammarTarget(s.start.code)?.title ?? s.start.code));
    if (s.kind === "extra") return t.extras[s.offer.exercise];
    if (s.kind !== "target") return t.steps[s.kind];
    const code = s.code;
    return (viewOf(code) ?? before.find((v) => v.code === code))?.title ?? code;
  }

  /** A finished step keeps the rung it was practised on, even if the session moved the Target up. */
  function detail(s: PlanStep, outcome: Outcome | undefined): string {
    if (s.kind === "warm-up") return t.cards(s.cards, s.words);
    if (s.kind === "vocabulary") return t.vocabularyCards(s.cards);
    if (s.kind === "check") return checked[s.check.code] ? t.checkResults[checked[s.check.code]!] : s.check.status === "active" ? t.returnCheck : t.check;
    if (s.kind === "conversation") return scenario.title;
    if (s.kind === "extra") return s.offer.story ? t.storyDue : t.extraDetails[s.offer.exercise];
    if (s.kind === "grammar") {
      if (s.start.kind === "check") return checked[s.start.check.code] ? t.checkResults[checked[s.start.check.code]!] : t.check;
      const practised = grammarTarget(s.start.code);
      return practised ? strings.grammar.rungs[practised.rung] : "";
    }
    const view = outcome ? before.find((v) => v.code === s.code) : viewOf(s.code);
    return view ? (strings.targets.rungs[view.rung] ?? view.rung) : "";
  }

  /** The Focus Items of the conversation, by title. */
  function toUse(s: PlanStep): { title: string; isNew: boolean }[] {
    if (s.kind !== "conversation" || typeof range.range !== "object") return [];
    const { focus } = range.range;
    return s.focusItems.flatMap((code) => focus.filter((f) => f.item.code === code).map((f) => ({ title: f.item.title, isNew: f.isNew })));
  }

  if (stage === "step" && step) {
    return (
      <section ref={top} class="plan">
        <p class="muted small">{t.stepOf(index + 1, steps.length, step.minutes)}</p>
        {step.kind === "warm-up" ? (
          <Round
            {...exercise}
            targets={targets}
            words={words.words}
            onReview={onReview}
            onRound={onRound}
            warmUp={step}
            onDone={(now, cards) => {
              setTargets(now);
              finishStep(cards > 0 ? "done" : "skipped");
            }}
          />
        ) : step.kind === "vocabulary" ? (
          <VocabularyRound state={vocabulary} voice={exercise.voice} limit={step.cards} inPlan onRound={onRound} onDone={(did) => finishStep(did ? "done" : "skipped")} />
        ) : step.kind === "check" ? (
          <TargetCheckStep
            key={step.check.code}
            {...exercise}
            due={step.check}
            onDone={(result) => {
              if (result) {
                setTargets(result.targets);
                setChecked({ ...checked, [step.check.code]: result.check ? (result.check.passed ? "passed" : "failed") : "unclear" });
              }
              finishStep(result ? "done" : "skipped");
            }}
          />
        ) : step.kind === "target" ? (
          <TargetStep
            key={step.code}
            {...exercise}
            target={viewOf(step.code)}
            done={(now) => {
              if (now) setTargets(now);
              finishStep(now ? "done" : "skipped");
            }}
          />
        ) : step.kind === "grammar" ? (
          <GrammarStep
            {...exercise}
            save={save}
            task={step.start.kind === "check" ? step.start : practiceTask(grammarTarget(step.start.code))}
            onDone={(outcome) => {
              if (outcome?.check) setChecked({ ...checked, [outcome.check.code]: outcome.check.passed ? "passed" : "failed" });
              finishStep(outcome ? "done" : "skipped");
            }}
          />
        ) : step.kind === "extra" ? (
          <ExtraStep {...exercise} offer={step.offer} phrases={phrases} state={speaking} reading={reading} list={{ apiUrl: exercise.apiUrl, words: words.words, setWords: words.set }} save={save} onRound={onRound} onDone={(did) => finishStep(did ? "done" : "skipped")} />
        ) : (
          <FocusStart {...exercise} talks={talks} state={range} codes={step.focusItems} scenario={scenario} behaviour={null} save={save} inPlan onDone={(spoke) => finishStep(spoke ? "done" : "skipped")} />
        )}
      </section>
    );
  }

  const list = (
    <ol class="plan-steps">
      {steps.map((s, i) => (
        <li key={i} class={outcomes[i] ?? ""} aria-current={stage === "between" && i === index ? "step" : undefined}>
          <span class="plan-mark" aria-hidden="true">{outcomes[i] === "done" ? "✓" : outcomes[i] === "skipped" ? "–" : i + 1}</span>
          <span>
            {title(s)}
            <span class="muted small plan-detail">{detail(s, outcomes[i])}</span>
            {toUse(s).map((f) => (
              <span key={f.title} class="muted small plan-detail">
                • <span lang="en">{f.title}</span>
                {f.isNew && !outcomes[i] && ` (${strings.focus.isNew})`}
              </span>
            ))}
          </span>
          <span class="muted small">{outcomes[i] ? t.outcomes[outcomes[i]] : t.minutes(s.minutes)}</span>
        </li>
      ))}
    </ol>
  );

  if (stage === "end") {
    const progress = planProgress(before, targets);
    return (
      <section class="card plan" ref={top}>
        <h2>{outcomes.includes("done") ? t.endTitle : t.endNothing}</h2>
        {list}
        {progress.length > 0 && <h3>{t.progressTitle}</h3>}
        <ul class="entries">
          {progress.map(({ target, change }) => (
            <li key={target.code} class={`entry target ${change === "moved-up" || change === "finished" ? "good" : ""}`}>
              <p class="entry-title"><strong>{target.title}</strong></p>
              {change !== "practised" && <p class="small">{t.changes[change]}</p>}
              {change !== "finished" && <TargetStanding target={target} />}
            </li>
          ))}
        </ul>
        <div class="actions">
          <button type="button" class="primary" onClick={onDone}>{t.close}</button>
        </div>
      </section>
    );
  }

  return (
    <section class="card plan" ref={top}>
      <h2>{t.title}</h2>
      {stage === "choose" && (
        <>
          <p id="plan-time">{t.howLong}</p>
          <div class="scale" role="group" aria-labelledby="plan-time">
            {PLAN_MINUTES.map((m, i) => (
              <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{i === 0 ? t.short(m) : t.minutes(m)}</button>
            ))}
          </div>
        </>
      )}
      {list}
      {stage === "choose" && active.length === 0 && <p class="muted small">{t.noTargets}</p>}
      {step?.kind === "conversation" && (
        <div class="notice">
          <strong>{scenario.title}</strong>
          <p class="small">{scenario.brief}</p>
          <button type="button" class="link small" onClick={() => setScenarioIndex(scenarioIndex + 1)}>{t.otherScenario}</button>
        </div>
      )}
      <div class="actions">
        <button type="button" class="primary" disabled={grammar === "loading"} onClick={startStep}>{stage === "choose" ? t.go : t.startStep}</button>
        {stage === "between" && <button type="button" onClick={() => finishStep("skipped")}>{t.skip}</button>}
        <button type="button" onClick={() => (stage === "choose" ? onDone() : setStage("end"))}>{stage === "choose" ? t.back : t.stop}</button>
      </div>
    </section>
  );
}

const practiceTask = (target: GrammarTargetView | undefined): GrammarTask | null => (target ? { kind: "practice", target } : null);

/** The grammar step; passed over in the unlikely case that its Target is not in the list. */
function GrammarStep({ task, ...props }: Omit<Parameters<typeof GrammarPractice>[0], "task" | "inPlan"> & { task: GrammarTask | null }) {
  useEffect(() => {
    if (!task) props.onDone(null);
  }, []);
  return task && <GrammarPractice {...props} task={task} inPlan />;
}

/** One Targeted Practice session; passed over when its Target left the active ones meanwhile, e.g. on another device. */
function TargetStep(
  props: Omit<Parameters<typeof Practice>[0], "target" | "inPlan" | "onDone"> & { target: TargetView | undefined; done: (targets: TargetView[] | null) => void },
) {
  const { target: current, done, ...exercise } = props;
  // Fixed for the session, which may itself move the Target.
  const [target] = useState(current);
  useEffect(() => {
    if (!target) done(null);
  }, []);
  return target ? <Practice {...exercise} target={target} inPlan onDone={done} /> : null;
}
