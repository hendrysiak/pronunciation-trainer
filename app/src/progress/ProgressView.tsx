import { dayStreak, hardErrorTrend, type StreakDayState, type TargetView, type TrendRow, type TrendSeries } from "@pronunciation-trainer/core";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { LevelsCard } from "../audit/LevelsCard";
import { ErrorProfileView } from "../ErrorProfileView";
import type { ProfileState } from "../profile";
import { GrammarTrend } from "../grammar/GrammarTrend";
import { day, strings } from "../strings";
import { RangeProgress } from "../range/RangeProgress";
import type { LearnerRangeState } from "../range/use-range";
import { TargetStanding } from "../TargetsView";
import type { VocabularyState } from "../vocabulary/use-vocabulary";
import type { WordListState } from "../words/use-words";
import { loadPracticeDays } from "./api";
import { localDay, type PracticeDay } from "./practice-day";

/** Diagnoses shown in the short trend; the full one has them all. */
const SHOWN_DIAGNOSES = 6;

type Loaded = Extract<ProfileState, { kind: "loaded" }>;

/** Where the Learner stands: the streak, what is due today, the Targets, the diagnosis trend, grammar, phrases and structures, and the CEFR levels. */
export function ProgressView(props: {
  learner: ProfileState | "loading";
  words: WordListState;
  vocabulary: VocabularyState;
  practice: PracticeDay;
  range: LearnerRangeState;
  apiUrl: string;
  signIn: string;
  reload: () => void;
  showTrend: () => void;
  /** Null without a scorer. */
  openAudit: (() => void) | null;
}) {
  const { learner, words, vocabulary, practice, range, apiUrl, signIn, reload, showTrend, openAudit } = props;
  const loaded = learner !== "loading" && learner.kind === "loaded" ? learner : null;
  return (
    <>
      <Streak apiUrl={apiUrl} practice={practice} />
      {loaded ? (
        <>
          <DueToday learner={loaded} words={words} vocabulary={vocabulary} />
          <ActiveTargets targets={loaded.targets} />
          <Trend trend={loaded.trend} showAll={showTrend} />
        </>
      ) : (
        <ErrorProfileView state={learner} reload={reload} signIn={signIn} />
      )}
      <GrammarTrend apiUrl={apiUrl} signIn={signIn} />
      <RangeProgress state={range} />
      <LevelsCard apiUrl={apiUrl} signIn={signIn} open={openAudit} />
    </>
  );
}

function Streak({ apiUrl, practice }: { apiUrl: string; practice: PracticeDay }) {
  const p = strings.progress;
  const [days, setDays] = useState<string[] | "loading" | "failed">("loading");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setDays("loading");
    void practice
      .flush()
      .then(() => loadPracticeDays(apiUrl))
      .then((r) => live && setDays(r.kind === "ok" ? r.body : "failed"));
    return () => {
      live = false;
    };
  }, [apiUrl, practice, tries]);

  if (days === "loading" || days === "failed") {
    return (
      <section class="card streak">
        <h2>{p.streakTitle}</h2>
        {days === "loading" ? (
          <p aria-busy="true">{p.streakLoading}</p>
        ) : (
          <>
            <p role="alert">{p.streakFailed}</p>
            <div class="actions">
              <button type="button" onClick={() => setTries(tries + 1)}>{strings.retry}</button>
            </div>
          </>
        )}
      </section>
    );
  }
  const streak = dayStreak([...days, ...practice.unsent()], localDay(new Date()));
  return (
    <section class="card streak">
      <h2>{p.streakTitle}</h2>
      <p class="streak-length">{p.days(streak.length)}</p>
      <ol class="week" aria-label={p.week}>
        {streak.week.map(({ day: d, state }, i) => (
          <li key={d} class={state}>
            <span class="small" aria-hidden="true">{p.weekdays[i]}</span>
            <span class="week-mark" aria-hidden="true">{MARKS[state]}</span>
            <span class="hidden">{`${day(d)}: ${p.dayStates[state]}`}</span>
          </li>
        ))}
      </ol>
      <p>{streak.todayDone ? p.todayDone : streak.endsToday ? p.endsToday : p.todayOpen}</p>
      <p class="muted small">{p.streakRule}</p>
    </section>
  );
}

const MARKS: Record<StreakDayState, string> = { done: "✓", off: "–", open: "", ahead: "", none: "" };

function DueToday({ learner, words, vocabulary }: { learner: Loaded; words: WordListState; vocabulary: VocabularyState }) {
  const p = strings.progress;
  const checks = learner.parked.due;
  const diagnosis = learner.nextDiagnosis?.due ?? false;
  const { due, forStart } = words.stats;
  const nothing = words.status === "loaded" && due === 0 && vocabulary.stats.due === 0 && checks.length === 0 && !diagnosis;
  return (
    <section class="card">
      <h2>{p.dueTitle}</h2>
      {nothing ? (
        <p class="notice">{p.nothingDue}</p>
      ) : (
        <ul class="due-list">
          <li>
            <span>{p.words}</span>
            <strong>{words.status === "loading" ? "…" : words.status === "failed" ? strings.trend.noData : due}</strong>
            {words.status === "failed" && <span class="muted small">{p.wordsFailed}</span>}
            {words.status === "loaded" && due > forStart && <span class="muted small">{p.wordsForStart(forStart)}</span>}
          </li>
          {vocabulary.stats.total > 0 && (
            <li>
              <span>{p.vocabulary}</span>
              <strong>{vocabulary.stats.due}</strong>
            </li>
          )}
          <li>
            <span>{p.checks}</span>
            <strong>{checks.length}</strong>
            {checks.length > 0 && <span class="muted small">{checks.map((c) => c.title).join(", ")}</span>}
          </li>
          {diagnosis && (
            <li>
              <span>{p.diagnosis}</span>
              <strong>{p.due}</strong>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function ActiveTargets({ targets }: { targets: TargetView[] }) {
  const p = strings.progress;
  const hard = targets.filter((t) => t.measure === "hard");
  const indicative = targets.filter((t) => t.measure === "indicative");
  const list = (shown: TargetView[]) => (
    <ul class="entries">
      {shown.map((t) => (
        <li key={t.code} class={`entry target ${t.score === null ? "" : t.score >= t.threshold ? "good" : "fair"}`}>
          <p class="entry-title"><strong>{t.title}</strong></p>
          <TargetStanding target={t} />
        </li>
      ))}
    </ul>
  );
  return (
    <section class="card">
      <h2>{p.targetsTitle}</h2>
      {targets.length === 0 && <p class="notice">{strings.targets.empty}</p>}
      {hard.length > 0 && list(hard)}
      {indicative.length > 0 && (
        <Indicative>{list(indicative)}</Indicative>
      )}
    </section>
  );
}

/** The latest Diagnostic Passage version's diagnoses: all hard errors together, and how each one changed. */
function Trend({ trend, showAll }: { trend: TrendSeries[]; showAll: () => void }) {
  const p = strings.progress;
  const [series] = trend;
  if (!series) {
    return (
      <section class="card">
        <h2>{p.trendTitle}</h2>
        <p class="notice">{p.noDiagnosis}</p>
      </section>
    );
  }
  const row = hardErrorTrend(series);
  const later = series.diagnoses.at(-1)!.role === "later";
  const changes = series.items.flatMap((i) => (i.measure === "hard" ? (i.points.at(-1)?.change ?? []) : []));
  const count = (change: string) => changes.filter((c) => c === change).length;
  const indicative = series.items.filter((i) => i.measure === "indicative" && i.points.at(-1)?.rate != null);
  return (
    <section class="card">
      <h2>{p.trendTitle}</h2>
      <p class="muted small">{p.trendIntro}</p>
      <TrendBars series={series} row={row} />
      {row.band && <p class="muted small">{p.baselineLine(percent(row.band.rate), Math.round(row.band.noise * 100))}</p>}
      {later ? (
        <p>{p.changes(count("better"), count("no-change"), count("worse"))}</p>
      ) : (
        <p class="notice">{series.baselineComplete ? strings.trend.noLater : strings.trend.noBaseline}</p>
      )}
      {indicative.length > 0 && (
        <Indicative>
          <ul class="due-list">
            {indicative.map((i) => (
              <li key={i.code}>
                <span>{i.title}</span>
                <strong>{percent(i.points.at(-1)!.rate!)}</strong>
                {i.band && <span class="muted small">{p.baselineWas(percent(i.band.rate))}</span>}
              </li>
            ))}
          </ul>
        </Indicative>
      )}
      <div class="actions">
        <button type="button" onClick={showAll}>{p.fullTrend}</button>
      </div>
    </section>
  );
}

/** One bar per diagnosis, oldest first, on one scale from zero, with the Baseline as a line across them. */
function TrendBars({ series, row }: { series: TrendSeries; row: TrendRow }) {
  const t = strings.trend;
  const shown = series.diagnoses.map((d, i) => ({ ...d, point: row.points[i] ?? null })).slice(-SHOWN_DIAGNOSES);
  // Some room after the longest bar.
  const top = 1.1 * Math.max(row.band?.rate ?? 0, 0.05, ...shown.map((d) => d.point?.rate ?? 0));
  const width = (rate: number) => `${(100 * rate) / top}%`;
  return (
    <ol class="trend-bars">
      {shown.map(({ id, day: on, role, point }) => (
        <li key={id}>
          <span class="small">
            {day(on)}
            {t.role[role] && <span class="muted trend-role">{t.role[role]}</span>}
          </span>
          <span class="trend-track" aria-hidden="true">
            {point?.rate != null && <span class="trend-bar" style={{ width: width(point.rate) }} />}
            {row.band && <span class="trend-baseline" style={{ left: width(row.band.rate) }} />}
          </span>
          <span>
            <strong>{point?.rate != null ? percent(point.rate) : point ? t.counts(point.errors, point.opportunities) : t.noData}</strong>
            {point?.change && (
              <span class={`change small ${point.change}`}>
                <span aria-hidden="true">{t.mark[point.change]}</span> {t.change[point.change]}
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** What Azure does not measure reliably, apart from the progress metrics and marked. */
function Indicative({ children }: { children: ComponentChildren }) {
  return (
    <section class="indicative">
      <h3>
        {strings.indicativeTitle} <span class="badge">{strings.indicativeBadge}</span>
      </h3>
      <p class="muted small">{strings.progress.indicativeIntro}</p>
      {children}
    </section>
  );
}

function percent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}
