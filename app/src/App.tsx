import { VOCABULARY_ROUND, type Activity, type AzureUsage, type LearnerWords, type NextDiagnosis, type RangeFeedback, type RangeTextSubmission, type TargetView } from "@pronunciation-trainer/core";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { AuditScreen } from "./audit/AuditScreen";
import { ClaudeSpendView } from "./ClaudeSpendView";
import { saveAttempt, saveAttempts, usageShare, type SaveResult } from "./attempts";
import type { Batch } from "./conversation/outbox";
import { ScenarioPicker, type PickedTalk } from "./conversation/ScenarioPicker";
import { Diagnosis } from "./diagnosis/Diagnosis";
import { ErrorProfileView } from "./ErrorProfileView";
import { finishRecount, loadProfile, type ProfileState } from "./profile";
import { analyseTalk } from "./range/api";
import { FocusPanel } from "./range/FocusPanel";
import { FocusStart } from "./range/FocusStart";
import { useRange } from "./range/use-range";
import { analyseText } from "./grammar/api";
import { GrammarCheck } from "./grammar/GrammarCheck";
import { GrammarPractice, type GrammarTask } from "./grammar/GrammarPractice";
import { GrammarView } from "./grammar/GrammarView";
import { createGrammarQueue } from "./grammar/queue";
import { ReadingRoom } from "./reading/ReadingRoom";
import { ScoreTest } from "./ScoreTest";
import { createAzureScorer } from "./scoring/azure-scorer";
import { sendFailure, withFailureLog } from "./scoring/failure-log";
import { createTokenSource, type TokenSource } from "./scoring/azure-token";
import type { Scored, Scorer } from "./scoring/scorer";
import { loadSession, loginUrl, type SessionState } from "./session";
import { day, strings } from "./strings";
import { DailyPlan } from "./plan/DailyPlan";
import { createTextQueue } from "./text-queue";
import { TrendView } from "./TrendView";
import { TargetsView } from "./TargetsView";
import { SettingsView } from "./SettingsView";
import { TestListView } from "./testing/TestListView";
import { useTestList } from "./testing/use-test-list";
import { submitPracticeDay } from "./progress/api";
import { createPracticeDay, usePracticeTimer } from "./progress/practice-day";
import { ProgressView } from "./progress/ProgressView";
import { Practice } from "./practice/Practice";
import { Round } from "./practice/Round";
import { PhraseRound } from "./phrases/PhraseRound";
import { dueTask, PhrasesView, type PhraseTask } from "./phrases/PhrasesView";
import { usePhrases } from "./phrases/use-phrases";
import { SpeakingExercise, SpeakingView, type SpeakingTask } from "./speaking/SpeakingView";
import { useSpeaking } from "./speaking/use-speaking";
import { useReading } from "./reading/use-reading";
import { useVocabulary } from "./vocabulary/use-vocabulary";
import { VocabularyRound } from "./vocabulary/VocabularyRound";
import { VocabularyView } from "./vocabulary/VocabularyView";
import { useWords } from "./words/use-words";
import { WordsView } from "./words/WordsView";
import { browserModelVoice } from "./practice/model-voice";

/** Screens to look at or choose from. On every other one the Learner exercises, and the time counts for the streak. */
const NOT_EXERCISES: readonly string[] = ["progress", "profile", "targets", "words", "grammar", "phrases", "speaking", "talk", "test", "settings", "trend", "test-list"];

export function App({ apiUrl }: { apiUrl: string | undefined }) {
  const [state, setState] = useState<SessionState | "loading">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!apiUrl) return;
    let live = true;
    setState("loading");
    loadSession(apiUrl)
      .catch((): SessionState => ({ kind: "unreachable" }))
      .then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, [apiUrl, attempt]);

  const retry = () => setAttempt((n) => n + 1);
  const tokens = useMemo(() => (apiUrl ? createTokenSource(apiUrl) : null), [apiUrl]);
  const scorer = useMemo(() => (apiUrl && tokens ? withFailureLog(createAzureScorer(tokens), (failed) => sendFailure(apiUrl, failed)) : null), [apiUrl, tokens]);

  return (
    <main>
      <h1>{strings.appName}</h1>
      {!apiUrl ? (
        <p role="alert">{strings.notConfigured}</p>
      ) : state === "loading" ? (
        <p aria-busy="true">{strings.loading}</p>
      ) : (
        <Status state={state} apiUrl={apiUrl} retry={retry} scorer={scorer} tokens={tokens} />
      )}
    </main>
  );
}

function Status(props: {
  state: SessionState;
  apiUrl: string;
  retry: () => void;
  scorer: Scorer | null;
  tokens: TokenSource | null;
}) {
  const { state, apiUrl, retry, scorer, tokens } = props;
  const signIn = loginUrl(apiUrl);
  switch (state.kind) {
    case "signed-in":
      return <SignedIn session={state.session} apiUrl={apiUrl} signIn={signIn} scorer={scorer} tokens={tokens} />;
    case "signed-out":
      return (
        <Problem title={strings.signedOutTitle} body={strings.signedOutBody}>
          <a class="button" href={signIn}>{strings.signIn}</a>
        </Problem>
      );
    case "unreachable": {
      const offline = !navigator.onLine;
      return (
        <Problem
          title={offline ? strings.offlineTitle : strings.unreachableTitle}
          body={offline ? strings.offlineBody : strings.unreachableBody}
        >
          {!offline && <a class="button" href={signIn}>{strings.signIn}</a>}
          <button type="button" onClick={retry}>{strings.retry}</button>
        </Problem>
      );
    }
    case "error":
      return (
        <Problem title={strings.errorTitle} body={strings.errorBody(state.status)}>
          <button type="button" onClick={retry}>{strings.retry}</button>
        </Problem>
      );
  }
}

function SignedIn(props: {
  session: Extract<SessionState, { kind: "signed-in" }>["session"];
  apiUrl: string;
  signIn: string;
  scorer: Scorer | null;
  tokens: TokenSource | null;
}) {
  const { session, apiUrl, signIn, scorer, tokens } = props;
  const [usage, setUsage] = useState<AzureUsage | null>(session.azureUsage);
  const [screen, setScreen] = useState<"progress" | "profile" | "plan" | "targets" | "words" | "word-round" | "vocabulary-round" | "grammar" | "grammar-check" | "grammar-practice" | "phrases" | "phrase-round" | "speaking" | "speaking-exercise" | "talk" | "conversation" | "reading" | "test" | "diagnosis" | "practice" | "round" | "settings" | "trend" | "audit" | "test-list">("profile");
  const testList = useTestList();
  const [practising, setPractising] = useState<TargetView | null>(null);
  const [grammarTask, setGrammarTask] = useState<GrammarTask | null>(null);
  const [phraseTask, setPhraseTask] = useState<{ task: PhraseTask; round: number } | null>(null);
  const [talk, setTalk] = useState<PickedTalk | null>(null);
  const voice = useMemo(() => browserModelVoice(tokens), [tokens]);
  const range = useRange(apiUrl, screen === "talk" || screen === "plan" || screen === "progress" ? screen : null);
  const [unchecked, setUnchecked] = useState(0);
  const grammar = useMemo(() => createGrammarQueue({ send: (text) => analyseText(apiUrl, text), onChange: setUnchecked }), [apiUrl]);
  const talks = useMemo(
    () => createTextQueue<RangeTextSubmission, RangeFeedback>({ key: "range-queue", isText: ({ lines }) => Array.isArray(lines), send: (talk) => analyseTalk(apiUrl, talk) }),
    [apiUrl],
  );
  const [learner, setLearner] = useState<ProfileState | "loading">("loading");
  const [load, setLoad] = useState(0);
  const reload = () => setLoad((n) => n + 1);
  const words = useWords(apiUrl, load);
  const phrases = usePhrases(apiUrl, screen === "phrases" || screen === "plan");
  const speaking = useSpeaking(apiUrl, screen === "speaking" || screen === "plan");
  const vocabulary = useVocabulary(apiUrl, screen === "words" || screen === "plan" || screen === "progress" || screen === "reading");
  const readingState = useReading(apiUrl, screen === "reading" || screen === "plan");
  /** The screen the vocabulary round was started from. */
  const [vocabularyFrom, setVocabularyFrom] = useState<"words" | "reading">("words");
  const [speakingTask, setSpeakingTask] = useState<SpeakingTask | null>(null);
  /** Where the trend was opened from. */
  const [trendFrom, setTrendFrom] = useState<"profile" | "progress">("profile");
  /** A book is open, not only the library. */
  const [reading, setReading] = useState(false);
  /** A task of the Skills Audit is open, not only its overview. */
  const [auditing, setAuditing] = useState(false);
  const practice = useMemo(() => createPracticeDay({ send: (day) => submitPracticeDay(apiUrl, day) }), [apiUrl]);
  usePracticeTimer(practice, screen === "reading" ? reading : screen === "audit" ? auditing : !NOT_EXERCISES.includes(screen));

  // GET /state feeds the profile, the Targets and the diagnosis card.
  useEffect(() => {
    let live = true;
    setLearner("loading");
    const fetchState = () => loadProfile(apiUrl).catch((): ProfileState => ({ kind: "unreachable" }));
    void fetchState().then(async (s) => {
      if (!live) return;
      setLearner(s);
      const counted = await finishRecount(s, fetchState, () => live);
      if (live && counted) setLearner(counted);
    });
    return () => {
      live = false;
    };
  }, [apiUrl, load]);

  // Texts left from last time, e.g. when the app was closed or offline.
  useEffect(() => {
    setUnchecked(grammar.waiting());
    void grammar.flush();
    void talks.flush();
    void practice.flush();
  }, [grammar, talks, practice]);

  function openTrend(from: typeof trendFrom) {
    setTrendFrom(from);
    setScreen("trend");
  }

  function leaveDiagnosis() {
    setScreen("profile");
    reload();
  }

  async function save(scored: Scored, activity: Activity): Promise<SaveResult> {
    return counted(await saveAttempt(apiUrl, { activity, audioSeconds: scored.audioSeconds, attempt: scored.attempt }));
  }

  async function saveBatch(batch: Batch): Promise<SaveResult> {
    return counted(await saveAttempts(apiUrl, batch));
  }

  function startPhrases(task: PhraseTask) {
    setPhraseTask((old) => ({ task, round: (old?.round ?? 0) + 1 }));
    setScreen("phrase-round");
  }

  function reviewVocabulary(from: typeof vocabularyFrom) {
    setVocabularyFrom(from);
    setScreen("vocabulary-round");
  }

  function reviewed(next: LearnerWords, azureUsage: AzureUsage | null) {
    words.set(next);
    if (azureUsage) setUsage(azureUsage);
  }

  /** Shows the new Azure usage that comes with a saved recording. */
  function counted(result: SaveResult): SaveResult {
    if (result.kind === "saved" && result.azureUsage) setUsage(result.azureUsage);
    return result;
  }

  return (
    <>
      <section class="card ok">
        <p>{strings.signedInAs(session.email)}</p>
        <p class="muted">{strings.learnerId(session.learnerId)}</p>
        <Usage usage={usage} />
        <ClaudeSpendView apiUrl={apiUrl} screen={screen} />
        {screen !== "settings" && screen !== "test-list" && screen !== "plan" && screen !== "diagnosis" && screen !== "practice" && screen !== "round" && screen !== "word-round" && screen !== "vocabulary-round" && screen !== "conversation" && screen !== "grammar-check" && screen !== "grammar-practice" && screen !== "phrase-round" && screen !== "speaking-exercise" && screen !== "audit" && (
          <div class="actions">
            <button type="button" disabled={learner === "loading" || learner.kind !== "loaded"} onClick={() => setScreen("settings")}>
              {strings.settings.open}
            </button>
            <button type="button" onClick={() => setScreen("test-list")}>{strings.testList.open(testList.left)}</button>
          </div>
        )}
      </section>
      {screen === "plan" && scorer && learner !== "loading" && learner.kind === "loaded" ? (
        <DailyPlan
          targets={learner.targets}
          active={learner.active}
          checks={learner.parked.forStart}
          words={words}
          vocabulary={vocabulary}
          onReview={reviewed}
          onRound={practice.roundDone}
          range={range}
          phrases={phrases}
          speaking={speaking}
          reading={readingState}
          apiUrl={apiUrl}
          signIn={signIn}
          scorer={scorer}
          voice={voice}
          save={saveBatch}
          analyse={grammar.add}
          talks={talks}
          onDone={() => {
            setScreen("profile");
            reload();
          }}
        />
      ) : screen === "practice" && scorer && practising ? (
        <Practice
          target={practising}
          apiUrl={apiUrl}
          signIn={signIn}
          scorer={scorer}
          voice={voice}
          analyse={grammar.add}
          onDone={() => {
            setScreen("targets");
            reload();
          }}
        />
      ) : (screen === "round" || screen === "word-round") && scorer ? (
        <Round
          key={screen}
          onlyWords={screen === "word-round"}
          words={words.words}
          onReview={reviewed}
          onRound={practice.roundDone}
          targets={learner !== "loading" && learner.kind === "loaded" ? learner.targets : []}
          apiUrl={apiUrl}
          signIn={signIn}
          scorer={scorer}
          voice={voice}
          onDone={() => {
            setScreen(screen === "word-round" ? "words" : "targets");
            reload();
          }}
        />
      ) : screen === "vocabulary-round" ? (
        <VocabularyRound state={vocabulary} voice={voice} limit={VOCABULARY_ROUND} onRound={practice.roundDone} onDone={() => setScreen(vocabularyFrom)} />
      ) : screen === "conversation" && scorer && talk ? (
        <FocusStart
          state={range}
          {...talk}
          apiUrl={apiUrl}
          signIn={signIn}
          scorer={scorer}
          voice={voice}
          save={saveBatch}
          analyse={grammar.add}
          talks={talks}
          onDone={() => setScreen("talk")}
        />
      ) : screen === "grammar-check" ? (
        <GrammarCheck apiUrl={apiUrl} signIn={signIn} onDone={() => setScreen("grammar")} />
      ) : screen === "grammar-practice" && scorer && grammarTask ? (
        <GrammarPractice task={grammarTask} apiUrl={apiUrl} signIn={signIn} scorer={scorer} voice={voice} save={saveBatch} onDone={() => setScreen("grammar")} />
      ) : screen === "phrase-round" && scorer && phraseTask ? (
        <PhraseRound
          key={phraseTask.round}
          task={phraseTask.task}
          apiUrl={apiUrl}
          signIn={signIn}
          scorer={scorer}
          voice={voice}
          save={saveBatch}
          onReview={phrases.set}
          onRound={practice.roundDone}
          more={phrases.stats.due > 0 ? () => startPhrases(dueTask(phrases.listed)) : null}
          onDone={() => setScreen("phrases")}
        />
      ) : screen === "speaking-exercise" && scorer && speakingTask ? (
        <SpeakingExercise task={speakingTask} state={speaking} apiUrl={apiUrl} signIn={signIn} scorer={scorer} voice={voice} save={saveBatch} onDone={() => setScreen("speaking")} />
      ) : screen === "settings" && learner !== "loading" && learner.kind === "loaded" ? (
        <SettingsView
          keepRecordings={learner.keepRecordings}
          apiUrl={apiUrl}
          signIn={signIn}
          onBack={() => {
            setScreen("profile");
            reload();
          }}
        />
      ) : screen === "test-list" ? (
        <TestListView state={testList} onBack={() => setScreen("profile")} />
      ) : screen === "trend" && learner !== "loading" && learner.kind === "loaded" ? (
        <TrendView trend={learner.trend} onBack={() => setScreen(trendFrom)} />
      ) : screen === "audit" && scorer ? (
        <AuditScreen
          apiUrl={apiUrl}
          signIn={signIn}
          scorer={scorer}
          voice={voice}
          save={saveBatch}
          analyse={grammar.add}
          onTask={setAuditing}
          onBack={() => {
            // The report may have brought new Targets.
            setScreen("progress");
            reload();
          }}
        />
      ) : screen === "diagnosis" && scorer ? (
        <Diagnosis
          apiUrl={apiUrl}
          signIn={signIn}
          scorer={scorer}
          analyse={grammar.add}
          onDone={() => leaveDiagnosis()}
          onPause={() => leaveDiagnosis()}
        />
      ) : (
        <>
          <section class="card start-card">
            <h2>{strings.plan.cardTitle}</h2>
            <p class="muted small">{strings.plan.cardBody}</p>
            <div class="actions">
              <button type="button" class="primary" disabled={learner === "loading" || learner.kind !== "loaded" || words.status === "loading" || !scorer} onClick={() => setScreen("plan")}>
                {strings.plan.start}
              </button>
            </div>
          </section>
          <DiagnosisCard learner={learner} start={() => setScreen("diagnosis")} showTrend={() => openTrend("profile")} />
          <section class="card">
            <h2>{strings.round.title}</h2>
            <p class="muted small">{strings.round.cardBody}</p>
            <div class="actions">
              <button type="button" class="primary" disabled={learner === "loading" || words.status === "loading" || !scorer} onClick={() => setScreen("round")}>{strings.round.start}</button>
            </div>
          </section>
          <nav class="tabs" aria-label={strings.navLabel}>
            {(["progress", "profile", "targets", "words", "grammar", "phrases", "speaking", "talk", "reading", "test"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-current={screen === s ? "page" : undefined}
                onClick={() => {
                  // The state may have changed since (practice, Reading Room): read it again.
                  if (s === "progress" || s === "profile" || s === "targets" || s === "words") reload();
                  if (s === "grammar") void grammar.flush();
                  setScreen(s);
                }}
              >
                {strings.nav[s]}
              </button>
            ))}
          </nav>
          {screen === "progress" && (
            <ProgressView
              learner={learner}
              words={words}
              vocabulary={vocabulary}
              practice={practice}
              range={range}
              apiUrl={apiUrl}
              signIn={signIn}
              reload={reload}
              showTrend={() => openTrend("progress")}
              openAudit={scorer ? () => setScreen("audit") : null}
            />
          )}
          {screen === "profile" && <ErrorProfileView state={learner} reload={reload} signIn={signIn} />}
          {screen === "targets" &&
            (learner !== "loading" && learner.kind === "loaded" ? (
              <TargetsView
                targets={learner.targets}
                parked={learner.parked}
                practise={
                  scorer
                    ? (target) => {
                        setPractising(target);
                        setScreen("practice");
                      }
                    : null
                }
              />
            ) : (
              <ErrorProfileView state={learner} reload={reload} signIn={signIn} />
            ))}
          {screen === "words" && (
            <>
              <WordsView apiUrl={apiUrl} state={words} signIn={signIn} reload={reload} review={scorer && learner !== "loading" ? () => setScreen("word-round") : null} />
              <VocabularyView apiUrl={apiUrl} state={vocabulary} signIn={signIn} start={() => reviewVocabulary("words")} />
            </>
          )}
          {screen === "grammar" && (
            <GrammarView
              apiUrl={apiUrl}
              signIn={signIn}
              waiting={unchecked}
              startCheck={() => setScreen("grammar-check")}
              practise={(task) => {
                setGrammarTask(task);
                setScreen("grammar-practice");
              }}
            />
          )}
          {screen === "phrases" && <PhrasesView apiUrl={apiUrl} signIn={signIn} state={phrases} voice={voice} start={scorer ? startPhrases : null} />}
          {screen === "speaking" && (
            <SpeakingView
              state={speaking}
              signIn={signIn}
              start={
                scorer
                  ? (task) => {
                      setSpeakingTask(task);
                      setScreen("speaking-exercise");
                    }
                  : null
              }
            />
          )}
          {screen === "talk" && (
            <>
              <FocusPanel apiUrl={apiUrl} state={range} voice={voice} />
              <ScenarioPicker
                apiUrl={apiUrl}
                last={typeof range.range === "object" ? range.range.take : null}
                pick={
                  scorer
                    ? (picked) => {
                        setTalk(picked);
                        setScreen("conversation");
                      }
                    : null
                }
              />
            </>
          )}
          {screen === "reading" && tokens && scorer && (
            <ReadingRoom
              apiUrl={apiUrl}
              signIn={signIn}
              tokens={tokens}
              scorer={scorer}
              voice={voice}
              save={saveBatch}
              state={readingState}
              vocabulary={vocabulary}
              list={{ apiUrl, words: words.words, setWords: words.set }}
              reviewVocabulary={() => reviewVocabulary("reading")}
              onReading={setReading}
            />
          )}
          {screen === "test" && scorer && <ScoreTest scorer={scorer} signIn={signIn} save={save} />}
        </>
      )}
    </>
  );
}

/** The home screen's way into a Pronunciation Diagnosis: when the next one is due, start or continue it, and the trend. */
function DiagnosisCard(props: { learner: ProfileState | "loading"; start: () => void; showTrend: () => void }) {
  const { learner, start, showTrend } = props;
  const d = strings.diagnosis;
  const loaded = learner !== "loading" && learner.kind === "loaded" ? learner : null;
  const open = loaded?.openDiagnosis ?? null;
  const next = loaded?.nextDiagnosis ?? null;
  return (
    <section class="card diagnosis-card">
      <h2>{d.cardTitle}</h2>
      {next && !open && <p class={next.due ? "due" : ""}>{dueText(next)}</p>}
      <p class="muted small">{d.cardBody}</p>
      <div class="actions">
        <button type="button" class="primary" disabled={learner === "loading"} onClick={start}>
          {open ? d.resume : d.start}
        </button>
        {loaded && loaded.trend.length > 0 && <button type="button" onClick={showTrend}>{strings.trend.open}</button>}
      </div>
    </section>
  );
}

function dueText(next: NextDiagnosis): string {
  const n = strings.diagnosis.next;
  if (next.kind === "first") return next.newPassage ? n.newPassage : n.first;
  if (next.kind === "second") return next.due ? n.second : n.secondLater(day(next.dueOn));
  return next.due ? n.regular : n.regularLater(day(next.dueOn));
}

/** Azure minutes used this month against the free 5 h. */
function Usage({ usage }: { usage: AzureUsage | null }) {
  if (!usage) return <p class="muted small">{strings.usageUnknown}</p>;
  const share = usageShare(usage);
  return (
    <div class={`usage ${share >= 0.8 ? "warn" : ""}`}>
      <p>{strings.usage(usage.seconds, usage.limitSeconds)}</p>
      <progress max={1} value={share} aria-label={strings.usageLabel} />
      {share >= 0.8 && <p class="small">{strings.usageHigh}</p>}
    </div>
  );
}

function Problem(props: { title: string; body: string; children: ComponentChildren }) {
  return (
    <section class="card problem" role="alert">
      <h2>{props.title}</h2>
      <p>{props.body}</p>
      <div class="actions">{props.children}</div>
    </section>
  );
}
