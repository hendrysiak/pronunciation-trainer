import {
  addExternal,
  addSpeaking,
  addStage,
  addWriting,
  answerStage,
  applyReportGrammarTargets,
  applyReportTargets,
  AuditConflict,
  auditView,
  comparedDiagnoses,
  completeAudit,
  effectiveness,
  effectivenessDue,
  efSetDue,
  isExpired,
  lastCompleted,
  linkDiagnosis,
  newAudit,
  nextAudit,
  parseExternal,
  parseSpeakingTask,
  parseStageAnswers,
  parseStageRequest,
  parseThreshold,
  parseWritingTask,
  probeDone,
  readingStats,
  probeGrammarCounts,
  pronunciationLevels,
  reportChoices,
  reportFacts,
  requireAllParts,
  requireOpen,
  stageToAsk,
  unfinishedAudit,
  withAudit,
  withReport,
  type AuditRecord,
  type AuditResponse,
  type AuditsResponse,
  type AuditTasks,
  type Rubrics,
  type ClaudeSpend,
  dayOf,
  countedGrammarSession,
  dueGrammarChecks,
  grammarForStart,
  grammarProfile,
  grammarSessionCounts,
  grammarTargetViews,
  grammarTrend,
  parkedGrammar,
  parseGrammarTargetCheck,
  recordGrammarCheck,
  parseAnswerRequest,
  parseGrammarPractice,
  parseItemsRequest,
  recordGrammarSession,
  scoreGrammarSession,
  scoreGrammarUse,
  selectGrammarTargets,
  parseGrammarCheck,
  parseGrammarText,
  SCHEMA_VERSION,
  scoreGrammarCheck,
  type GrammarAnalysisResponse,
  type GrammarAnswerResponse,
  type GrammarItemsResponse,
  type GrammarPracticeResponse,
  type GrammarPromotion,
  type GrammarQuestionsResponse,
  type GrammarSession,
  type GrammarTargetCheckResponse,
  type GrammarCatalogue,
  type GrammarCheck,
  type GrammarRecord,
  type GrammarResponse,
  type LearnerGrammar,
  type LearnerGrammarTargets,
  addScenarios,
  addTalk,
  carryFocusItems,
  introduceFocusItem,
  parseFocusCodes,
  parsePaceRequest,
  parseRangeText,
  rangeFeedback,
  rangeQuestion,
  reviewUsedPhrases,
  nextTake,
  takeOf,
  type Behaviours,
  recordRangeUse,
  rangeView,
  refreshRange,
  setRangePace,
  swapFocusItem,
  takeExtraItem,
  type LearnerRange,
  type PickContext,
  type RangeCatalogue,
  type RangeAnalysisResponse,
  type RangeItem,
  type RangeTextRequest,
  type RangeResponse,
  libraryView,
  parseTopic,
  removeScenario,
  suggestionsDue,
  type OwnScenario,
  type ScenarioLibraryView,
  applyDiagnosisUpdate,
  azureUsage,
  DiagnosisConflict,
  diagnosisTrend,
  errorProfile,
  InvalidSubmission,
  parseFailedRecording,
  isResumable,
  newDiagnosis,
  nextDiagnosis,
  parseDiagnosisUpdate,
  partKey,
  planDiagnosis,
  targetViews,
  parseAttemptBatch,
  parseTurnRequest,
  SUBMISSION_LIMITS,
  assessRound,
  parseAssessment,
  parseCardSubmission,
  parsePracticeSubmission,
  recordCard,
  EXERCISE_LADDER,
  recordSession,
  scoreSession,
  thresholdFor,
  dueChecks,
  parkedTargets,
  parseCheckSubmission,
  recordTargetCheck,
  scoreCheck,
  addPracticeDay,
  parsePracticeDay,
  type PracticeDaysResponse,
  addWord,
  lexiconIpa,
  parseNewWord,
  parseWordRemoval,
  parseWordReview,
  removeWord,
  reviewWord,
  wordScore,
  forgottenPhrase,
  parsePhraseCheck,
  parsePhraseSetChoice,
  phraseGrade,
  reviewPhrase,
  takePhraseSet,
  type PhraseCheck,
  type PhraseCheckResponse,
  type PhraseSets,
  type PhrasesResponse,
  addTelling,
  bannedWords,
  isGuessed,
  markDone,
  parseExplanation,
  parseTelling,
  parseVersions,
  type GuessCards,
  type GuessResponse,
  type LearnerSpeaking,
  type RegisterResponse,
  type RetellingTopics,
  type Situations,
  type SpeakingResponse,
  type LearnerWords,
  type WordReviewResponse,
  type WordsResponse,
  type CheckResponse,
  type TargetCheck,
  type PracticeResponse,
  type RoundOutcome,
  type RoundResponse,
  type Promotion,
  MAX_BOOK_BYTES,
  MAX_SEGMENT_AUDIO_BYTES,
  parseBookSummary,
  parseFeedbackRequest,
  toRecord,
  type AzureUsage,
  type Catalogue,
  type DiagnosisRecord,
  type ConversationTurnResponse,
  type FeedbackResponse,
  type FreshPassage,
  type Lexicon,
  type ExerciseSets,
  type DiagnosisResponse,
  type LearnerState,
  type Passage,
  type Scenarios,
  type Topics,
  type WordList,
  recordingSlot,
  withFreshCheck,
  wordErrors,
  type SettingsResponse,
  type WhisperResponse,
  type StateResponse,
  type SessionInfo,
  addReadingCheck,
  addReadingReport,
  addVocabulary,
  parseCheckAnswers,
  parseNarratorChoice,
  parseNewVocabulary,
  parseQuestionsRequest,
  parseReadingReport,
  parseSentenceRequest,
  parseTranslationRequest,
  parseVocabularyRemoval,
  parseVocabularyReview,
  removeVocabulary,
  reviewVocabulary,
  type CheckAnswersResponse,
  type LearnerReading,
  type LearnerVocabulary,
  type NarratorResponse,
  type QuestionsResponse,
  type ReadingResponse,
  type TranslationResponse,
  type VocabularyResponse,
} from "@pronunciation-trainer/core";
import type { AccessVerifier } from "./access";
import type { BookCatalogue } from "./book-catalogue";
import type { Config } from "./config";
import type { DataStore } from "./data-store";
import { FreshPassageFailed, generateFreshPassage, type Prompt } from "./fresh-passages";
import { partnerLine, type PartnerPrompt } from "./conversation";
import { giveFeedback, type TipPrompt } from "./feedback";
import { analyseGrammar, judgeGrammarAnswer, writeGrammarItems, writeGrammarQuestions, type GrammarAnswerPrompt, type GrammarItemsPrompt, type GrammarQuestionsPrompt } from "./grammar";
import { checkPhrase } from "./phrases";
import { analyseRange } from "./range";
import { scoreSpeaking, scoreWriting, writeProbeStage, writeReport, type AuditPrompts } from "./audit";
import { commentOnTone, guessWord } from "./speaking";
import { LlmError, type Llm } from "./llm";
import type { SpendMeter } from "./claude-spend";
import type { RecordingStore } from "./recordings";
import { TranscriberError, type Transcriber } from "./transcriber";
import type { Limiter } from "./limits";
import type { NarratorCatalogue } from "./narrator-catalogue";
import { markAnswers, translateSentence, translateWord, writeQuestions } from "./reading-help";
import type { ReadingStore } from "./reading-store";
import { scenarioFromTopic, suggestScenarios, type ScenarioPrompt } from "./scenarios";
import type { SpeechTokens } from "./speech-tokens";

export interface Deps {
  verifier: AccessVerifier;
  config: Config;
  /** The Error Catalogue the profile is computed with. */
  catalogue: Catalogue;
  /** What a Pronunciation Diagnosis is made of. */
  content: { passage: Passage; wordList: WordList; topics: Topics; sets: ExerciseSets; lexicon: Lexicon; freshPrompt: Prompt; tipPrompt: TipPrompt; scenarios: Scenarios; behaviours: Behaviours; partnerPrompt: PartnerPrompt; scenarioPrompt: ScenarioPrompt; range: RangeCatalogue; grammar: GrammarCatalogue; grammarCheck: () => GrammarCheck; grammarPrompt: Prompt; grammarItemsPrompt: GrammarItemsPrompt; grammarQuestionsPrompt: GrammarQuestionsPrompt; grammarAnswerPrompt: GrammarAnswerPrompt; rangePrompt: Prompt; phraseSets: PhraseSets; phrasePrompt: Prompt; situations: Situations; registerPrompt: Prompt; retellingTopics: RetellingTopics; guessCards: GuessCards; guessPrompt: Prompt; translationPrompt: Prompt; sentencePrompt: Prompt; questionsPrompt: Prompt; marksPrompt: Prompt; auditTasks: AuditTasks; rubrics: Rubrics; auditPrompts: AuditPrompts };
  /** Claude through the Anthropic API; null when the API key is not set. */
  llm?: Llm | null;
  /** Counts what Claude costs. */
  spend?: SpendMeter | null;
  /** Null when the Azure key or region is not set. */
  speechTokens: SpeechTokens | null;
  /** Null when the GitHub token or the data repo is not set. */
  data: DataStore | null;
  /** Whisper; null without the Workers AI binding. */
  transcriber?: Transcriber | null;
  /** The two recordings kept for the human rating; null when the data repo is not set. */
  recordings?: RecordingStore | null;
  /** Reading Room storage; null when the data repo is not set. */
  reading?: ReadingStore | null;
  /** Gutenberg search and downloads. */
  books?: BookCatalogue | null;
  /** LibriVox recordings. */
  narrators?: NarratorCatalogue | null;
  limiter: Limiter;
  /** How long starting a diagnosis waits for its Fresh Passage; 25 s by default. */
  freshDeadlineMs?: number;
  now?: () => Date;
  newId?: () => string;
}

type Handler = (
  req: Request,
  ctx: { email: string; deps: Deps; params: Record<string, string> },
) => Response | Promise<Response>;

/** Far above any real submission (a few kB per Attempt), far below what could hold minutes of audio. */
const MAX_BODY_BYTES = 512 * 1024;
/** 16 kHz mono 16-bit WAV is 32 kB a second: over a minute for one chunk, which takes about 10 s to read. */
const MAX_WAV_BYTES = 2.5 * 1024 * 1024;

const routes: Record<string, Partial<Record<string, Handler>>> = {
  "/session": {
    GET: async (_req, { email, deps }) =>
      json({
        learnerId: deps.config.learnerId,
        email,
        azureUsage: await currentUsage(deps),
      } satisfies SessionInfo),
  },
  "/claude/spend": {
    // What Claude has cost this month, by what it was asked for.
    GET: async (_req, { deps }) => {
      if (!deps.spend) return json({ error: "spend_not_configured" }, 503);
      try {
        return json((await deps.spend.read()) satisfies ClaudeSpend);
      } catch (error) {
        console.warn("claude: spend not read", String(error));
        return json({ error: "spend_unavailable" }, 502);
      }
    },
  },
  "/azure/token": {
    POST: async (_req, { deps }) => {
      if (!deps.speechTokens) return json({ error: "azure_not_configured" }, 503);
      try {
        return json(await deps.speechTokens.issue());
      } catch (error) {
        console.warn("azure: token request failed", String(error));
        return json({ error: "azure_unavailable" }, 502);
      }
    },
  },
  "/attempts": {
    POST: async (req, { deps }) => {
      if (!deps.data) return json({ error: "storage_not_configured" }, 503);
      const body = await readJson(req);
      if ("error" in body) return json({ error: body.error }, body.status);
      let batch;
      try {
        batch = parseAttemptBatch(body.value);
      } catch (error) {
        if (error instanceof InvalidSubmission) return json({ error: "invalid_attempts", details: error.message }, 400);
        throw error;
      }
      const createdAt = now(deps);
      // With a batch id the record ids are known, so a batch sent again is not stored twice.
      const { batchId } = batch;
      const records = batch.attempts.map((s, i) =>
        toRecord(s, { id: batchId === null ? newId(deps) : `${batchId}-${i}`, learnerId: deps.config.learnerId, createdAt }),
      );
      let state;
      try {
        ({ state } = await deps.data.appendAttempts(records));
      } catch (error) {
        console.warn("data: attempts not stored", String(error));
        return json({ error: "storage_unavailable" }, 502);
      }
      return json(
        {
          ids: records.map((r) => r.id),
          // Null if the Attempts are stored but the state could not be updated; POST /state/rebuild fixes it.
          azureUsage: state ? azureUsage(state, createdAt) : null,
        },
        201,
      );
    },
  },
  "/attempts/failed": {
    // Why a recording got no score, so that a bad evening can be explained later. Never audio.
    POST: async (req, { deps }) => {
      const body = await readJson(req);
      if ("error" in body) return json({ error: body.error }, body.status);
      let failed;
      try {
        failed = parseFailedRecording(body.value);
      } catch (error) {
        if (error instanceof InvalidSubmission) return json({ error: "invalid_failure", details: error.message }, 400);
        throw error;
      }
      return withData(deps, "failure not stored", async (data) => {
        const id = newId(deps);
        await data.saveFailure({ id, learnerId: deps.config.learnerId, schemaVersion: SCHEMA_VERSION, createdAt: now(deps).toISOString(), ...failed });
        return json({ id }, 201);
      });
    },
  },
  "/state": {
    GET: async (_req, { deps }) => {
      if (!deps.data) return json({ error: "storage_not_configured" }, 503);
      try {
        // The app asks again while `state.recount` is there: each request counts a little more.
        const state = await deps.data.recount();
        return json(stateBody(state, deps));
      } catch (error) {
        console.warn("data: state not read", String(error));
        return json({ error: "storage_unavailable" }, 502);
      }
    },
  },
  "/state/rebuild": {
    POST: async (_req, { deps }) => {
      if (!deps.data) return json({ error: "storage_not_configured" }, 503);
      try {
        const state = await deps.data.rebuildState();
        return json(stateBody(state, deps));
      } catch (error) {
        console.warn("data: state not rebuilt", String(error));
        return json({ error: "storage_unavailable" }, 502);
      }
    },
  },
  "/diagnoses": {
    // Resumes today's unfinished diagnosis (200) or starts a new one (201).
    // With `?words=all`, for a Skills Audit, a new one says the whole Word List.
    POST: (req, { deps }) =>
      withData(deps, "diagnosis not started", async (data) => {
        const at = now(deps);
        const { passage, wordList, topics } = deps.content;
        const state = await data.readState();
        const open = [...state.diagnoses].reverse().find((d) => isResumable(d, at) && d.passageVersion === passage.version);
        const found = open && (await data.readDiagnosis(open.id));
        if (found && isResumable(found.record, at)) {
          const { record, fresh } = await withFresh(data, found);
          return json(await diagnosisBody(record, deps, data, fresh));
        }

        const completed = state.diagnoses.filter((d) => d.completedAt !== null).length;
        const id = newId(deps);
        // Without Claude, or if it fails or is slow, the diagnosis goes on without a Fresh Passage.
        const fresh = await freshPassage(deps, data, at, AbortSignal.timeout(deps.freshDeadlineMs ?? FRESH_PASSAGE_DEADLINE_MS)).catch((error) => {
          console.warn("fresh passage: none for this diagnosis", String(error));
          return null;
        });
        const stored = await storedRecordings(deps, state);
        const keepRecording = recordingSlot(state, new Set(stored), at);
        const plan = planDiagnosis({ passage, fresh, wordList, topics, targets: state.targets, completed, keepRecording, allWords: new URL(req.url).searchParams.get("words") === "all" });
        const record = newDiagnosis(plan, {
          id,
          learnerId: deps.config.learnerId,
          catalogueVersion: deps.catalogue.version,
          now: at,
        });
        // Listed in the state first, so a diagnosis that exists can always be found to resume.
        // (A listed one whose record failed to write is not found, and the next start makes a new one.)
        await data.listDiagnosis(record);
        await data.writeDiagnosis(record, null);
        await dropAbandonedRecordings(deps, state, stored);
        return json(await diagnosisBody(record, deps, data, fresh), 201);
      }),
  },
  "/diagnoses/:id": {
    PATCH: (req, { deps, params }) =>
      withData(deps, "diagnosis not updated", async (data) => {
        const read = await data.readDiagnosis(params.id!);
        if (!read) return json({ error: "not_found" }, 404);
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        const { passage } = deps.content;
        if (read.record.plan.passageVersion !== passage.version) return json({ error: "expired" }, 409);
        const { fresh, ...found } = await withFresh(data, read);
        let update;
        try {
          update = parseDiagnosisUpdate(body.value, found.record, { passage, fresh });
        } catch (error) {
          if (error instanceof InvalidSubmission) return json({ error: "invalid_update", details: error.message }, 400);
          throw error;
        }

        // Completed before, but the state may have missed it (its write failed): list it again.
        if (update.kind === "complete" && found.record.completedAt !== null) {
          await data.listDiagnosis(found.record);
          return json(await diagnosisBody(found.record, deps, data, fresh));
        }

        const at = now(deps);
        let next: DiagnosisRecord;
        try {
          next = applyDiagnosisUpdate(found.record, update, at);
        } catch (error) {
          if (error instanceof DiagnosisConflict) return json({ error: error.reason }, 409);
          throw error;
        }

        if (update.kind === "part") {
          // The Attempts first: a part marked done must never lack its Attempts. Their ids
          // name the part, so a retry after a failed record write does not store them twice.
          const part = partKey(update.part);
          const records = update.attempts.map((s, i) =>
            toRecord(s, {
              id: `${found.record.id}-${part}-${i}`,
              learnerId: deps.config.learnerId,
              createdAt: at,
              diagnosisId: found.record.id,
              part,
            }),
          );
          await data.appendAttempts(records);
        }
        // Applied to the record as it is now: a Whisper check or another device may have changed it meanwhile.
        try {
          const written = await data.updateDiagnosis(found.record.id, (r) => applyDiagnosisUpdate(r, update, at));
          if (!written) return json({ error: "not_found" }, 404);
          next = written;
        } catch (error) {
          if (error instanceof DiagnosisConflict) return json({ error: error.reason }, 409);
          throw error;
        }

        if (update.kind === "complete") await data.listDiagnosis(next);
        return json(await diagnosisBody(next, deps, data, fresh));
      }),
  },
  "/whisper": {
    // One Fresh Passage chunk as WAV: ?diagnosis=<id>&chunk=<index>. Whisper transcribes it, the word
    // errors go into the diagnosis, and the audio is dropped, unless this diagnosis's recording is kept.
    POST: (req, { deps }) =>
      withData(deps, "fresh passage not checked", async (data) => {
        const { transcriber } = deps;
        if (!transcriber) return json({ error: "transcriber_not_configured" }, 503);
        const query = new URL(req.url).searchParams;
        const id = query.get("diagnosis") ?? "";
        const index = /^\d{1,3}$/.test(query.get("chunk") ?? "") ? Number(query.get("chunk")) : -1;
        if (!ID.test(id) || index < 0) return json({ error: "invalid_query" }, 400);
        const body = await readWav(req);
        if ("error" in body) return json({ error: body.error }, body.status);

        const found = await data.readDiagnosis(id);
        const plan = found?.record.plan;
        if (!found || !plan?.fresh || index >= plan.fresh.chunkCount) return json({ error: "not_found" }, 404);
        // Tried first, but a failure does not cost the check: the error is answered at the end, and
        // the app sends the chunk again.
        let keepError: unknown = null;
        if (plan.keepRecording) {
          await keepRecording(deps, data, id, index, body.wav).catch((error: unknown) => (keepError = error));
        }

        // Known when an earlier try got this far but its answer was lost, or keeping the audio failed.
        let check = found.record.freshChecks.find((c) => c.index === index);
        const isNew = !check;
        if (!check) {
          const chunk = (await data.readFreshPassage(plan.fresh.id))?.chunks[index];
          if (!chunk) return json({ error: "not_found" }, 404);
          let transcript;
          try {
            transcript = await transcriber.transcribe(body.wav);
          } catch (error) {
            if (!(error instanceof TranscriberError)) throw error;
            console.warn("whisper: no transcript", error.message);
            return json({ error: "transcriber_unavailable" }, 502);
          }
          const added = { index, transcript: transcript.slice(0, SUBMISSION_LIMITS.textLength), ...wordErrors(chunk.text, transcript) };
          const record = await data.updateDiagnosis(id, (r) => withFreshCheck(r, added));
          // Completed while Whisper was listening: its summary in the state misses this check.
          if (record?.completedAt) await data.listDiagnosis(record);
          check = added;
        }
        if (keepError) throw keepError;
        return json({ check } satisfies WhisperResponse, isNew ? 201 : 200);
      }),
  },
  "/settings": {
    // Opting out of kept recordings deletes them. They go first: if that fails, the setting still says they are kept.
    PATCH: (req, { deps }) =>
      withData(deps, "settings not changed", async (data) => {
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        const value = body.value as { keepRecordings?: unknown } | null;
        const keepRecordings = value?.keepRecordings;
        if (typeof keepRecordings !== "boolean" || Object.keys(value!).length !== 1) return json({ error: "invalid_settings" }, 400);
        const deleteAll = async () => {
          for (const id of (await deps.recordings?.list()) ?? []) await deps.recordings!.remove(id);
        };
        if (!keepRecordings) await deleteAll();
        const state = await data.updateState((s) => ({ ...s, settings: { ...s.settings, keepRecordings } }));
        // Again, for a recording that was being saved while the setting changed.
        if (!keepRecordings) await deleteAll();
        return json({ settings: state.settings } satisfies SettingsResponse);
      }),
  },
  "/practice": {
    // One finished Targeted Practice session of an active Target: its Attempts are
    // stored (they never feed the Error Profile) and the session may move the Target up.
    POST: (req, { deps }) =>
      withData(deps, "practice session not stored", async (data) => {
        const submission = await readPractice(req, deps, parsePracticeSubmission);
        if (submission instanceof Response) return submission;
        const { code, sessionId } = submission;
        const state = await data.readState();
        const target = state.targets.active.find((t) => t.code === code);
        const at = now(deps);
        const threshold = thresholdFor(state.settings, code);
        if (!target) {
          // The session that finished the ladder, sent again (its answer was lost): answer as before.
          const finished = state.targets.consolidating.find((t) => t.code === code && t.lastSession === sessionId);
          if (!finished) return json({ error: "not_active" }, 409);
          const last = EXERCISE_LADDER[EXERCISE_LADDER.length - 1]!;
          const session = scoreSession(deps.catalogue, submission, { sets: deps.content.sets, rung: last, threshold, lexicon: deps.content.lexicon, now: at });
          return json({
            session,
            promotion: { code, from: last, to: "consolidating" },
            targets: targetViews(deps.catalogue, state.targets, state.settings),
          } satisfies PracticeResponse);
        }

        // The Attempts first, with ids from the session, so a resent session stores them once.
        const records = submission.attempts.map((s, i) =>
          toRecord(s, { id: `${sessionId}-${i}`, learnerId: deps.config.learnerId, createdAt: at, target: code }),
        );
        await data.appendAttempts(records);

        const session = scoreSession(deps.catalogue, submission, {
          sets: deps.content.sets,
          rung: target.rung,
          threshold,
          lexicon: deps.content.lexicon,
          now: at,
        });
        let promotion: Promotion = null;
        const next = await data.updateState((s) => {
          promotion = null;
          // Another device may have finished the Target meanwhile; then this session changes nothing.
          if (!s.targets.active.some((t) => t.code === code)) return s;
          const recorded = recordSession(s.targets, code, session, at);
          promotion = recorded.promotion;
          return { ...s, targets: recorded.targets };
        });
        return json(
          { session, promotion, targets: targetViews(deps.catalogue, next.targets, next.settings) } satisfies PracticeResponse,
          201,
        );
      }),
  },
  "/practice/cards": {
    // One scored quick round card of a Target, sent as soon as it is scored, so stopping a round
    // loses nothing. Cards add up to sessions. A card whose Target has moved on is only stored.
    POST: (req, { deps }) =>
      withData(deps, "round card not stored", async (data) => {
        const card = await readPractice(req, deps, parseCardSubmission);
        if (card instanceof Response) return card;
        const at = now(deps);
        const { cardId, code, attempts } = card;
        await data.appendAttempts(
          attempts.map((s, i) => toRecord(s, { id: `${cardId}-${i}`, learnerId: deps.config.learnerId, createdAt: at, target: code })),
        );
        return roundResponse(deps, data, at, (targets, context) => recordCard(targets, card, context));
      }),
  },
  "/practice/assessment": {
    // The self-assessment and Claude's verdict that end an indicative Target's session of round cards.
    POST: (req, { deps }) =>
      withData(deps, "round not assessed", async (data) => {
        const assessment = await readPractice(req, deps, parseAssessment);
        if (assessment instanceof Response) return assessment;
        return roundResponse(deps, data, now(deps), (targets, context) => assessRound(targets, assessment, context));
      }),
  },
  "/practice/checks": {
    // One finished Target Check: it moves a Consolidating or Mastered Target. Only a check that is due
    // counts, so the same one done on two devices does not count twice.
    POST: (req, { deps }) =>
      withData(deps, "target check not stored", async (data) => {
        const submission = await readPractice(req, deps, parseCheckSubmission);
        if (submission instanceof Response) return submission;
        const { checkId, code, attempts } = submission;
        const at = now(deps);
        const answer = (check: TargetCheck | null, { targets, settings }: LearnerState, status: number) =>
          json({ check, targets: targetViews(deps.catalogue, targets, settings) } satisfies CheckResponse, status);

        const state = await data.readState();
        // Sent again after a lost answer.
        const counted = state.targets.checks.find((c) => c.id === checkId);
        if (counted) return answer(counted, state, 200);
        if (!dueChecks(state, deps.catalogue, at).some((d) => d.code === code)) return json({ error: "not_due" }, 409);

        // The Attempts first, with ids from the check, so a resent check stores them once.
        await data.appendAttempts(
          attempts.map((s, i) => toRecord(s, { id: `${checkId}-${i}`, learnerId: deps.config.learnerId, createdAt: at, target: code })),
        );
        const result = scoreCheck(deps.catalogue, submission, { sets: deps.content.sets, threshold: thresholdFor(state.settings, code), lexicon: deps.content.lexicon });
        if (!result) return answer(null, state, 201);
        let check: TargetCheck | null = null;
        const next = await data.updateState((s) => {
          check = s.targets.checks.find((c) => c.id === checkId) ?? null;
          // Another device may have done this check meanwhile; then this one changes nothing.
          const due = check ? undefined : dueChecks(s, deps.catalogue, at).find((d) => d.code === code);
          if (!due) return s;
          const recorded = recordTargetCheck(s.targets, due, { id: checkId, ...result }, at);
          check = recorded.check;
          return { ...s, targets: recorded.targets };
        });
        return check ? answer(check, next, 201) : json({ error: "not_due" }, 409);
      }),
  },
  "/practice-days": {
    // The days that count for the streak. The app decides when one does (a round, or 5 minutes of any
    // exercise), because time without a recording is known only there; it also works out the streak.
    GET: (_req, { deps }) =>
      withData(deps, "practice days not read", async (data) => json({ days: (await data.readPracticeDays()).days } satisfies PracticeDaysResponse)),
    POST: (req, { deps }) =>
      withData(deps, "practice day not stored", async (data) => {
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        let day: string;
        try {
          day = parsePracticeDay(body.value, now(deps));
        } catch (error) {
          if (error instanceof InvalidSubmission) return json({ error: "invalid_day", details: error.message }, 400);
          throw error;
        }
        const { days } = await data.updatePracticeDays((d) => addPracticeDay(d, day));
        return json({ days } satisfies PracticeDaysResponse, 201);
      }),
  },
  "/words": {
    // The Learner's changes to the Word List and its reviews. The built-in words are in the app, which
    // also works out what is due.
    GET: (_req, { deps }) => withData(deps, "words not read", async (data) => json({ words: await data.readWords() } satisfies WordsResponse)),
    // Adds a word, or brings back a removed one.
    POST: (req, { deps }) =>
      changeWords(req, deps, parseNewWord, (words, word) => {
        const ipa = lexiconIpa(word.word, deps.content.lexicon);
        return addWord(words, deps.content.wordList, { ...word, ...(ipa === undefined ? {} : { ipa }) }, now(deps));
      }),
  },
  "/words/remove": {
    POST: (req, { deps }) => changeWords(req, deps, parseWordRemoval, (words, word) => removeWord(words, deps.content.wordList, word)),
  },
  "/words/reviews": {
    // One scored Word List card: its Attempt is stored and FSRS sets when the word comes back.
    POST: (req, { deps }) =>
      withData(deps, "word review not stored", async (data) => {
        const review = await readPractice(req, deps, parseWordReview, "invalid_review");
        if (review instanceof Response) return review;
        const { reviewId: id, word, attempts } = review;
        const at = now(deps);
        // The Attempts first, with ids from the review, so a resent review stores them once.
        const { state } = await data.appendAttempts(
          attempts.map((s, i) => toRecord(s, { id: `${id}-${i}`, learnerId: deps.config.learnerId, createdAt: at })),
        );
        const words = await data.updateWords((w) => reviewWord(w, deps.content.wordList, { id, word, score: wordScore(review) }, at));
        return json({ words, azureUsage: state && azureUsage(state, at) } satisfies WordReviewResponse, 201);
      }),
  },
  "/phrases": {
    // The Phrase Sets the Learner has taken and their reviews. The sets themselves are in the app, which
    // also works out what is due and when to suggest a new one.
    GET: (_req, { deps }) => withData(deps, "phrases not read", async (data) => json({ phrases: await data.readPhrases() } satisfies PhrasesResponse)),
  },
  "/phrases/sets": {
    // Takes a new set: its items are due at once. They do not become Focus Items.
    POST: (req, { deps }) =>
      withData(deps, "phrase set not taken", async (data) => {
        const code = await readPractice(req, deps, (body) => parsePhraseSetChoice(body, deps.content.phraseSets), "invalid_set");
        if (code instanceof Response) return code;
        return json({ phrases: await data.updatePhrases((p) => takePhraseSet(p, code, now(deps))) } satisfies PhrasesResponse, 201);
      }),
  },
  "/phrases/check": {
    // Haiku checks how the item is used in a spoken sentence, and FSRS sets when it comes back. Without
    // a sentence (the Learner did not remember) there is nothing to ask. The sentence is not stored here:
    // the recording is an Attempt like any other.
    POST: (req, { deps }) =>
      withData(deps, "phrase review not stored", async (data) => {
        const said = await readPractice(req, deps, (body) => parsePhraseCheck(body, deps.content.phraseSets), "invalid_check");
        if (said instanceof Response) return said;
        const { id, item, sentence, hinted } = said;
        let check: PhraseCheck = forgottenPhrase();
        if (sentence !== "") {
          if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
          try {
            check = await checkPhrase({ llm: deps.llm, prompt: deps.content.phrasePrompt, item, sentence, signal: AbortSignal.timeout(LLM_DEADLINE_MS) });
          } catch (error) {
            return llmFailure(error, "phrase check");
          }
        }
        const review = { id, code: item.code, grade: phraseGrade(check.result, hinted) };
        const phrases = await data.updatePhrases((p) => reviewPhrase(p, deps.content.phraseSets, review, now(deps)));
        return json({ check, phrases } satisfies PhraseCheckResponse, 201);
      }),
  },
  "/speaking": {
    // What the Learner has done of Three Ways, Retelling and Without the Word: dates and the pace of each
    // telling. The app works out what comes next.
    GET: (_req, { deps }) => withData(deps, "speaking exercises not read", async (data) => json({ speaking: await data.readSpeaking() } satisfies SpeakingResponse)),
  },
  "/stories/tellings": {
    // The pace of one telling of a story. The recording is an Attempt like any other.
    POST: (req, { deps }) =>
      withData(deps, "telling not stored", async (data) => {
        const telling = await readPractice(req, deps, (body) => parseTelling(body, deps.content.retellingTopics), "invalid_telling");
        if (telling instanceof Response) return telling;
        const at = now(deps);
        const speaking = await data.updateSpeaking((s) => {
          const stories = addTelling(s.stories, telling, at);
          return stories === s.stories ? s : { ...s, stories };
        });
        return json({ speaking } satisfies SpeakingResponse, 201);
      }),
  },
  "/register/comment": {
    // Haiku comments on the tone of one message said to a friend, a colleague and a client. No score, and
    // nothing said is stored here.
    POST: async (req, { deps }) => {
      const said = await readPractice(req, deps, (body) => parseVersions(body, deps.content.situations), "invalid_versions");
      if (said instanceof Response) return said;
      if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
      let comments;
      try {
        comments = await commentOnTone({ llm: deps.llm, prompt: deps.content.registerPrompt, ...said, signal: AbortSignal.timeout(LLM_DEADLINE_MS) });
      } catch (error) {
        return llmFailure(error, "comment on tone");
      }
      return json({ comments, speaking: await doneNow(deps, "situations", said.situation.id) } satisfies RegisterResponse, 201);
    },
  },
  "/words/guess": {
    // Haiku guesses the word from the transcript of an explanation; the core finds the words that were not allowed.
    POST: async (req, { deps }) => {
      const said = await readPractice(req, deps, (body) => parseExplanation(body, deps.content.guessCards), "invalid_explanation");
      if (said instanceof Response) return said;
      if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
      const { card, transcript } = said;
      let guess;
      try {
        guess = await guessWord({ llm: deps.llm, prompt: deps.content.guessPrompt, card, transcript, signal: AbortSignal.timeout(LLM_DEADLINE_MS) });
      } catch (error) {
        return llmFailure(error, "guess");
      }
      const speaking = await doneNow(deps, "cards", card.id);
      return json({ guess, guessed: isGuessed(guess, card), banned: bannedWords(transcript, card), speaking } satisfies GuessResponse, 201);
    },
  },
  "/feedback": {
    // A Polish tip on one recording, or a comment on a finished session with a verdict for the
    // indicative promotion rule. The tip is kept in the data repo with its prompt version.
    POST: async (req, { deps }) => {
      if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
      const body = await readJson(req);
      if ("error" in body) return json({ error: body.error }, body.status);
      let feedback;
      try {
        feedback = await giveFeedback({
          llm: deps.llm,
          prompt: deps.content.tipPrompt,
          request: parseFeedbackRequest(body.value, deps.catalogue),
          catalogue: deps.catalogue,
          sets: deps.content.sets,
          lexicon: deps.content.lexicon,
          id: newId(deps),
          learnerId: deps.config.learnerId,
          now: now(deps),
          signal: AbortSignal.timeout(LLM_DEADLINE_MS),
        });
      } catch (error) {
        if (error instanceof InvalidSubmission) return json({ error: "invalid_feedback", details: error.message }, 400);
        return llmFailure(error, "tip");
      }
      // The Learner is waiting for the tip: failing to keep a copy must not cost them it.
      await deps.data?.saveTip(feedback).catch((error: unknown) => console.warn("data: tip not stored", String(error)));
      return json({ feedback } satisfies FeedbackResponse, 201);
    },
  },
  "/conversation/turn": {
    // The partner's next line for a scenario and the conversation so far. The
    // Learner's scored utterances go to POST /attempts, so neither waits for the other.
    POST: async (req, { deps }) => {
      if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
      const body = await readJson(req);
      if ("error" in body) return json({ error: body.error }, body.status);
      try {
        const turn = parseTurnRequest(body.value, deps.content);
        const line = await partnerLine({ llm: deps.llm, prompt: deps.content.partnerPrompt, turn, signal: AbortSignal.timeout(LLM_DEADLINE_MS) });
        return json({ line } satisfies ConversationTurnResponse);
      } catch (error) {
        if (error instanceof InvalidSubmission) return json({ error: "invalid_turn", details: error.message }, 400);
        return llmFailure(error, "partner's line");
      }
    },
  },
  "/scenarios": {
    // The scenarios Claude wrote for the Learner; the built-in ones are in the app.
    GET: (_req, { deps }) => withData(deps, "scenarios not read", async (data) => json(libraryView(await data.readLibrary()) satisfies ScenarioLibraryView)),
    // A new scenario from the Learner's own topic.
    POST: (req, { deps }) =>
      withData(deps, "scenario not stored", async (data) => {
        if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        let scenario: OwnScenario;
        try {
          scenario = await scenarioFromTopic({ ...scenarioWriter(deps, deps.llm), topic: parseTopic(body.value) });
        } catch (error) {
          if (error instanceof InvalidSubmission) return json({ error: "invalid_topic", details: error.message }, 400);
          // Asking again would be refused again: the Learner has to change the topic.
          if (error instanceof LlmError && error.reason === "refused") return json({ error: "topic_refused" }, 422);
          return llmFailure(error, "scenario");
        }
        await data.updateLibrary((l) => addScenarios(l, [scenario]));
        return json({ scenario }, 201);
      }),
  },
  "/scenarios/suggestions": {
    // Writes the suggestions that are due, from the Targets and the earlier conversations.
    POST: (_req, { deps }) =>
      withData(deps, "suggestions not stored", async (data) => {
        const [library, { targets }] = await Promise.all([data.readLibrary(), data.readState()]);
        const count = suggestionsDue(library);
        if (count === 0) return json(libraryView(library) satisfies ScenarioLibraryView);
        if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
        let written: OwnScenario[];
        try {
          const { catalogue, content } = deps;
          written = await suggestScenarios({ ...scenarioWriter(deps, deps.llm), count, library, targets, catalogue, builtIn: content.scenarios });
        } catch (error) {
          return llmFailure(error, "suggestions");
        }
        return json(libraryView(await data.updateLibrary((l) => addScenarios(l, written))) satisfies ScenarioLibraryView, 201);
      }),
  },
  "/scenarios/talks": {
    // A conversation held, with an id from the app: counted once, however often it is sent.
    // `focusItems` (optional) are the codes it carried, so the others have their turn next.
    POST: (req, { deps }) =>
      withData(deps, "talk not stored", async (data) => {
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        const { id, scenarioId, focusItems } = (body.value ?? {}) as Record<string, unknown>;
        if (typeof id !== "string" || !ID.test(id) || typeof scenarioId !== "string") return json({ error: "invalid_talk" }, 400);
        let carried: RangeItem[];
        try {
          carried = parseFocusCodes(focusItems, deps.content.range);
        } catch (error) {
          if (error instanceof InvalidSubmission) return json({ error: "invalid_talk", details: error.message }, 400);
          throw error;
        }
        const at = now(deps).toISOString();
        let known = true;
        await data.updateLibrary((l) => {
          const scenario = [...deps.content.scenarios.scenarios, ...l.scenarios].find((s) => s.id === scenarioId);
          known = scenario !== undefined;
          return scenario ? addTalk(l, { id, scenarioId, title: scenario.title, at }) : l;
        });
        if (!known) return json({ error: "not_found" }, 404);
        if (carried.length > 0) await data.updateRange((r) => carryFocusItems(r, carried.map((i) => i.code), new Date(at)));
        return json({ stored: true }, 201);
      }),
  },
  "/scenarios/:id": {
    // Hides one of the Learner's own scenarios; it is kept so that it is not suggested again.
    PATCH: (req, { deps, params }) =>
      withData(deps, "scenario not removed", async (data) => {
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        if ((body.value as { removed?: unknown } | null)?.removed !== true) return json({ error: "invalid_scenario" }, 400);
        return json(libraryView(await data.updateLibrary((l) => removeScenario(l, params.id!))) satisfies ScenarioLibraryView);
      }),
  },
  "/range": {
    // The Range Pace and the Focus Items; the weekly look at the pace happens on the way.
    GET: (_req, { deps }) => withData(deps, "range not read", (data) => changeRange(deps, data, (r) => r)),
  },
  "/range/pace": {
    // Sets the Range Pace, or takes one extra Focus Item now.
    POST: (req, { deps }) =>
      withData(deps, "pace not changed", async (data) => {
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        let request: ReturnType<typeof parsePaceRequest>;
        try {
          request = parsePaceRequest(body.value);
        } catch (error) {
          if (error instanceof InvalidSubmission) return json({ error: "invalid_pace", details: error.message }, 400);
          throw error;
        }
        return changeRange(deps, data, (r, context) => ("pace" in request ? setRangePace(r, request.pace, context.now) : takeExtraItem(refreshRange(r, context), context)));
      }),
  },
  "/range/swap": {
    // Puts a Focus Item at the end of the queue and picks the next one.
    POST: (req, { deps }) => focusItemRoute(req, deps, "item not swapped", swapFocusItem),
  },
  "/range/introduced": {
    // The Learner has finished a new Focus Item's card.
    POST: (req, { deps }) => focusItemRoute(req, deps, "item not marked as introduced", (r, code, { now }) => introduceFocusItem(r, code, now)),
  },
  "/range/analyse": {
    // Haiku marks where the items fitted, were used or tried in a finished conversation, and suggests
    // richer versions of the Learner's sentences. The app chooses the id: a conversation sent again
    // is not analysed or counted twice. The latest conversation is kept for a Second Take.
    POST: (req, { deps }) =>
      withData(deps, "range analysis not stored", async (data) => {
        const { llm } = deps;
        if (!llm) return json({ error: "llm_not_configured" }, 503);
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        const { range: catalogue, phraseSets, rangePrompt } = deps.content;
        let talk: RangeTextRequest;
        try {
          talk = parseRangeText(body.value, deps.content, now(deps));
        } catch (error) {
          if (error instanceof InvalidSubmission) return json({ error: "invalid_text", details: error.message }, 400);
          throw error;
        }
        const known = await data.findRangeRecord(talk.id, dayOf(talk.at));
        let record = known;
        if (!record) {
          const [range, phrases] = await Promise.all([data.readRange(), data.readPhrases()]);
          const question = rangeQuestion({ range, phrases }, talk.openings, deps.content);
          try {
            const analysis = await analyseRange({ llm, prompt: rangePrompt, lines: talk.lines, question, signal: AbortSignal.timeout(ANALYSIS_DEADLINE_MS) });
            record = {
              id: talk.id,
              learnerId: deps.config.learnerId,
              schemaVersion: SCHEMA_VERSION,
              createdAt: talk.at,
              catalogueVersion: catalogue.version,
              promptVersion: rangePrompt.version,
              model: rangePrompt.model,
              carried: talk.openings.filter((o) => o.kind === "focus").map((o) => o.code),
              practised: [...question.focus, ...question.acquired].map((i) => i.code),
              ...analysis,
            };
          } catch (error) {
            return llmFailure(error, "range analysis");
          }
          await data.saveRangeRecord(record);
        }
        // Also when it is known: the earlier try may have failed before it was counted.
        const counted = record;
        const context = await pickContext(deps, data);
        const feedback = rangeFeedback(counted, deps.content);
        const take = takeOf(talk, feedback);
        await data.updateRange((r) => {
          const next = refreshRange(recordRangeUse(refreshRange(r, context), counted), context);
          return take ? { ...next, take: nextTake(next.take, take, talk.take!.isSecond) } : next;
        });
        // A Phrase Set item used correctly is a good review; also one sent again counts once.
        if (counted.phrases.length > 0) await data.updatePhrases((p) => reviewUsedPhrases(p, phraseSets, counted));
        return json({ feedback } satisfies RangeAnalysisResponse, known ? 200 : 201);
      }),
  },
  "/range/rebuild": {
    // Counts the Range Profile again from the records.
    POST: (_req, { deps }) =>
      withData(deps, "range not rebuilt", async (data) => json({ range: rangeView(await data.rebuildRange(), deps.content.range, now(deps)) } satisfies RangeResponse)),
  },
  "/grammar": {
    // The Grammar Profile of the last 4 weeks with its trend, the Grammar Targets and their checks; free
    // places are filled on the way.
    GET: (_req, { deps }) => withData(deps, "grammar not read", async (data) => grammarBody(deps, data, await data.readGrammar())),
  },
  "/grammar/check": {
    // The closed answers of a Grammar Check, scored by the core.
    POST: (req, { deps }) =>
      withData(deps, "grammar check not stored", async (data) => {
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        const { grammar } = deps.content;
        const check = deps.content.grammarCheck();
        let taken: ReturnType<typeof parseGrammarCheck>;
        try {
          taken = parseGrammarCheck(body.value, check, grammar);
        } catch (error) {
          if (error instanceof InvalidSubmission) return json({ error: "invalid_check", details: error.message }, 400);
          throw error;
        }
        const record: GrammarRecord = { ...grammarMeta(deps, taken.id), source: "check", checkVersion: check.version, items: scoreGrammarCheck(check, taken.answers) };
        return grammarBody(deps, data, await data.saveGrammarRecord(record), 201);
      }),
  },
  "/grammar/analyse": {
    // Haiku marks the grammar errors and correct uses in what the Learner said or wrote. The app
    // chooses the id: a text sent again is not analysed or counted twice.
    POST: (req, { deps }) =>
      withData(deps, "grammar analysis not stored", async (data) => {
        const { llm } = deps;
        if (!llm) return json({ error: "llm_not_configured" }, 503);
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        let text: ReturnType<typeof parseGrammarText>;
        try {
          text = parseGrammarText(body.value);
        } catch (error) {
          if (error instanceof InvalidSubmission) return json({ error: "invalid_text", details: error.message }, 400);
          throw error;
        }
        const meta = grammarMeta(deps, text.id);
        const known = await data.findGrammarRecord(text.id, dayOf(meta.createdAt));
        let analysis = known;
        if (!analysis) {
          const { grammar, grammarPrompt } = deps.content;
          try {
            const items = await analyseGrammar({ llm, prompt: grammarPrompt, lines: text.lines, catalogue: grammar, signal: AbortSignal.timeout(ANALYSIS_DEADLINE_MS) });
            analysis = { ...meta, source: text.source, promptVersion: grammarPrompt.version, model: grammarPrompt.model, items };
          } catch (error) {
            return llmFailure(error, "grammar analysis");
          }
        }
        // Also when it is known: the earlier try may have failed before its day was counted.
        await data.saveGrammarRecord(analysis);
        return json({ analysis } satisfies GrammarAnalysisResponse, known ? 200 : 201);
      }),
  },
  "/grammar/items": {
    // A session's exercises for a Grammar Target's rung, each with its answer and a line in Polish on
    // why it is right, so that closed answers need no more requests. On the last rung: questions to
    // answer in free speech.
    POST: (req, { deps }) =>
      grammarExercise(req, deps, async (body, llm) => {
        const { item, rung } = parseItemsRequest(body, deps.content.grammar);
        const { grammarItemsPrompt, grammarQuestionsPrompt } = deps.content;
        const signal = AbortSignal.timeout(GRAMMAR_ITEMS_DEADLINE_MS);
        if (rung === "use") return { questions: await writeGrammarQuestions({ llm, prompt: grammarQuestionsPrompt, item, signal }) } satisfies GrammarQuestionsResponse;
        return { exercises: await writeGrammarItems({ llm, prompt: grammarItemsPrompt, item, rung, signal }) } satisfies GrammarItemsResponse;
      }),
  },
  "/grammar/answer": {
    // Haiku's verdict on a typed or spoken answer that is not one of the expected ones.
    POST: (req, { deps }) =>
      grammarExercise(req, deps, async (body, llm) => {
        const request = parseAnswerRequest(body, deps.content.grammar);
        const prompt = deps.content.grammarAnswerPrompt;
        return { verdict: await judgeGrammarAnswer({ llm, prompt, ...request, signal: AbortSignal.timeout(LLM_DEADLINE_MS) }) } satisfies GrammarAnswerResponse;
      }),
  },
  "/grammar/practice": {
    // One finished session of a Grammar Target, scored by the core; it may move the Target up. Written
    // answers also count in the Grammar Profile; picking from options and saying a given sentence do
    // not. Free speech is scored from its analysis, which `/grammar/analyse` has stored under the same id.
    POST: (req, { deps }) =>
      withData(deps, "grammar session not stored", async (data) => {
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        const { grammar: catalogue, grammarItemsPrompt: prompt } = deps.content;
        let submission: ReturnType<typeof parseGrammarPractice>;
        try {
          submission = parseGrammarPractice(body.value, catalogue);
        } catch (error) {
          if (error instanceof InvalidSubmission) return json({ error: "invalid_session", details: error.message }, 400);
          throw error;
        }
        const { id, code, rung } = submission;
        const before = await data.readGrammarTargets();
        const at = now(deps);
        const answer = (session: GrammarSession | null, promotion: GrammarPromotion, targets: LearnerGrammarTargets, status: number) =>
          json({ session, promotion, targets: grammarTargetViews(catalogue, targets) } satisfies GrammarPracticeResponse, status);
        const counted = countedGrammarSession(before, code, id);
        if (counted) return answer(counted, null, before, 200);
        // The session that finished the ladder, sent again (its answer was lost).
        const finished = rung === "use" && before.consolidating.some((t) => t.code === code && t.lastSession === id);
        if (!finished && !before.active.some((t) => t.code === code && t.rung === rung)) return json({ error: "not_active" }, 409);

        let session: GrammarSession | null;
        if (submission.rung === "use") {
          // Said just before midnight, it is stored under yesterday.
          const yesterday = new Date(at.getTime() - 86_400_000);
          const analysis = (await data.findGrammarRecord(id, dayOf(at))) ?? (await data.findGrammarRecord(id, dayOf(yesterday)));
          if (analysis?.source !== "practice") return json({ error: "not_analysed" }, 409);
          session = scoreGrammarUse(submission, analysis, at);
          if (finished) return answer(session, { code, from: rung, to: "consolidating" }, before, 200);
          if (!session) return answer(null, null, before, 200);
        } else {
          session = scoreGrammarSession(submission, at);
        }
        // The record first: sent again after a failure below, it is stored once.
        if (submission.rung === "correct") {
          await data.saveGrammarRecord({ ...grammarMeta(deps, id), source: "writing", promptVersion: prompt.version, model: prompt.model, items: grammarSessionCounts(submission) });
        }
        // Only a Target that finishes the ladder, from its last rung, frees a place.
        const profile = submission.rung === "use" ? grammarProfile(catalogue, await data.readGrammar(), at) : null;
        let promotion: GrammarPromotion = null;
        const targets = await data.updateGrammarTargets((t) => {
          const recorded = recordGrammarSession(t, code, session);
          promotion = recorded.promotion;
          return promotion?.to === "consolidating" ? selectGrammarTargets(recorded.targets, profile, at) : recorded.targets;
        });
        return answer(session, promotion, targets, 201);
      }),
  },
  "/grammar/target-checks": {
    // One finished Target Check of a Grammar Target that finished the ladder; it moves the Target. Only a
    // check that is due counts, so the same one done on two devices does not count twice.
    POST: (req, { deps }) =>
      withData(deps, "grammar target check not stored", async (data) => {
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        const catalogue = deps.content.grammar;
        let submission: ReturnType<typeof parseGrammarTargetCheck>;
        try {
          submission = parseGrammarTargetCheck(body.value, catalogue);
        } catch (error) {
          if (error instanceof InvalidSubmission) return json({ error: "invalid_check", details: error.message }, 400);
          throw error;
        }
        const at = now(deps);
        const { days } = await data.readGrammar();
        let check: TargetCheck | null = null;
        let isNew = false;
        const targets = await data.updateGrammarTargets((t) => {
          // Sent again after a lost answer.
          check = t.checks.find((c) => c.id === submission.id) ?? null;
          const due = check ? undefined : dueGrammarChecks(t, days, catalogue, at).find((d) => d.code === submission.code);
          isNew = due !== undefined;
          if (!due) return t;
          const recorded = recordGrammarCheck(t, due, submission, at);
          check = recorded.check;
          return recorded.targets;
        });
        if (!check) return json({ error: "not_due" }, 409);
        return json({ check, targets: grammarTargetViews(catalogue, targets) } satisfies GrammarTargetCheckResponse, isNew ? 201 : 200);
      }),
  },
  "/grammar/rebuild": {
    POST: (_req, { deps }) => withData(deps, "grammar not rebuilt", async (data) => grammarBody(deps, data, await data.rebuildGrammar())),
  },
  "/passages/fresh": {
    // A new Fresh Passage, checked and stored; never one served before.
    POST: (_req, { deps }) =>
      withData(deps, "fresh passage not made", async (data) => {
        if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
        try {
          return json({ passage: await freshPassage(deps, data, now(deps)) }, 201);
        } catch (error) {
          if (error instanceof FreshPassageFailed) return json({ error: "fresh_passage_failed", problems: error.problems }, 502);
          if (error instanceof LlmError) {
            console.warn("llm: fresh passage", error.message);
            return json({ error: "llm_unavailable" }, 502);
          }
          throw error;
        }
      }),
  },
  "/reading/search": {
    GET: async (req, { deps }) => {
      if (!deps.books) return json({ error: "catalogue_not_configured" }, 503);
      const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
      if (q.length < 2 || q.length > 200) return json({ error: "invalid_query" }, 400);
      try {
        return json({ results: await deps.books.search(q) });
      } catch (error) {
        console.warn("reading: search failed", String(error));
        return json({ error: "catalogue_unavailable" }, 502);
      }
    },
  },
  "/reading/gutenberg/:n/epub": {
    GET: async (_req, { deps, params }) => {
      if (!deps.books) return json({ error: "catalogue_not_configured" }, 503);
      const id = Number(params.n);
      if (!Number.isSafeInteger(id) || id < 1) return json({ error: "not_found" }, 404);
      try {
        const data = await deps.books.epub(id);
        if (!data) return json({ error: "not_found" }, 404);
        return new Response(data, { headers: { "Content-Type": "application/epub+zip" } });
      } catch (error) {
        console.warn("reading: EPUB download failed", String(error));
        return json({ error: "catalogue_unavailable" }, 502);
      }
    },
  },
  "/reading/books": {
    GET: (_req, { deps }) => withReading(deps, async (reading) => json({ books: await reading.list() })),
    // Adds a book stored with PUT to the library.
    POST: (req, { deps }) =>
      withReading(deps, async (reading) => {
        const book = await readPractice(req, deps, parseBookSummary, "invalid_book");
        if (book instanceof Response) return book;
        await reading.addToLibrary(book);
        return json({ book }, 201);
      }),
  },
  "/reading/books/:id": {
    // The stored book, as the app wrote it.
    GET: (_req, { deps, params }) => withReading(deps, async (reading) => passOn(await reading.book(params.id!))),
    PUT: (req, { deps, params }) =>
      withReading(deps, async (reading) => {
        const body = await readBytes(req, MAX_BOOK_BYTES);
        if ("error" in body) return json({ error: body.error }, body.status);
        await reading.saveBook(params.id!, body.bytes);
        return json({ stored: true }, 201);
      }),
  },
  "/reading/books/:id/audio/:n/:n": {
    GET: (_req, { deps, params }) => withReading(deps, async (reading) => passOn(await reading.audio(params.id!, Number(params.n0), Number(params.n1)))),
    PUT: (req, { deps, params }) =>
      withReading(deps, async (reading) => {
        const body = await readBytes(req, MAX_SEGMENT_AUDIO_BYTES);
        if ("error" in body) return json({ error: body.error }, body.status);
        await reading.saveAudio(params.id!, Number(params.n0), Number(params.n1), body.bytes);
        return json({ stored: true }, 201);
      }),
  },
  "/audit": {
    // The Skills Audit in progress, when the next one is due and the latest levels.
    GET: (_req, { deps }) =>
      withData(deps, "audit not read", async (data) => {
        const at = now(deps);
        const audits = await data.readAudits();
        const open = unfinishedAudit(audits);
        const record = open && (await withLinkedDiagnosis(data, open.id));
        return json({
          current: record && auditView(record, at),
          last: lastCompleted(audits),
          next: nextAudit(audits, at),
          external: audits.external,
          efSetDue: efSetDue(audits, at),
        } satisfies AuditsResponse);
      }),
  },
  "/audits": {
    // Goes on with the unfinished audit (200) unless its week is over; else starts a new one (201).
    POST: (_req, { deps }) =>
      withData(deps, "audit not started", async (data) => {
        const at = now(deps);
        const audits = await data.readAudits();
        const open = unfinishedAudit(audits);
        const found = open && (await data.readAudit(open.id));
        if (found && !isExpired(found, at)) return auditBody(found, deps);
        const record = newAudit(deps.content.auditTasks, { id: newId(deps), learnerId: deps.config.learnerId, earlier: audits.audits.length, now: at });
        // The record first: one that is not listed costs nothing, a listed one must exist.
        await data.createAudit(record);
        await data.updateAudits((a) => withAudit(a, record));
        return auditBody(record, deps, 201);
      }),
  },
  "/audits/external": {
    // The result of a test taken elsewhere (EF SET, Vocabulary Size Test), entered by hand.
    POST: (req, { deps }) =>
      withData(deps, "test result not stored", async (data) => {
        const result = await readPractice(req, deps, parseExternal, "invalid_result");
        if (result instanceof Response) return result;
        const at = now(deps);
        const audits = await data.updateAudits((a) => addExternal(a, result, at));
        return json({ external: audits.external, efSetDue: efSetDue(audits, at) } satisfies Pick<AuditsResponse, "external" | "efSetDue">, 201);
      }),
  },
  "/audits/:id": {
    GET: (_req, { deps, params }) =>
      withData(deps, "audit not read", async (data) => {
        const record = await data.readAudit(params.id!);
        return record ? auditBody(record, deps) : json({ error: "not_found" }, 404);
      }),
  },
  "/audits/:id/speaking": {
    // Sonnet judges one speaking task from its transcript; pronunciation comes from Azure's scores.
    POST: (req, { deps, params }) =>
      auditTask(req, deps, params.id!, parseSpeakingTask, async (record, said, { data, llm }) => {
        if (record.speaking.some((s) => s.kind === said.kind)) return record;
        requireOpen(record, "A", now(deps));
        const { rubrics, auditPrompts } = deps.content;
        const prompt = auditPrompts.speaking;
        const task = record.tasks.speaking.find((t) => t.kind === said.kind)!;
        const criteria = await scoreSpeaking({ llm, prompt, rubric: rubrics.speaking, task, said, signal: AbortSignal.timeout(AUDIT_DEADLINE_MS) });
        const at = now(deps);
        const pronunciation = pronunciationLevels(said.scores);
        const result = { ...said, taskId: task.id, at: at.toISOString(), criteria, pronunciation, promptVersion: prompt.version, rubricVersion: rubrics.speaking.version, model: prompt.model };
        return data.updateAudit(record.id, (r) => addSpeaking(r, result, at));
      }),
  },
  "/audits/:id/probes": {
    // The next set of questions of a probe, at the level the answers so far lead to.
    POST: (req, { deps, params }) =>
      auditTask(req, deps, params.id!, parseStageRequest, async (record, { skill, stage }, { data, llm }) => {
        const level = stageToAsk(record, skill, stage, now(deps));
        if (!level) return record;
        const { rubrics, auditPrompts, grammar } = deps.content;
        const signal = AbortSignal.timeout(AUDIT_DEADLINE_MS);
        const set = await writeProbeStage({ llm, prompts: auditPrompts, rubric: rubrics.probes, catalogue: grammar, skill, level, earlier: record.probes[skill], now: now(deps), signal });
        return data.updateAudit(record.id, (r) => addStage(r, skill, stage, set, now(deps)));
      }),
  },
  "/audits/:id/answers": {
    POST: (req, { deps, params }) =>
      withData(deps, "audit answers not stored", async (data) => {
        const body = await readPractice(req, deps, parseStageAnswers, "invalid_answers");
        if (body instanceof Response) return body;
        const { skill, stage, answers } = body;
        return auditConflicts(async () => {
          const record = await data.updateAudit(params.id!, (r) => answerStage(r, skill, stage, answers, now(deps)));
          if (!record) return json({ error: "not_found" }, 404);
          // Also when they were answered before: the earlier try may have failed after the answers were stored.
          if (skill === "grammar" && probeDone(record, skill)) await saveProbeGrammar(deps, data, record);
          return auditBody(record, deps, 201);
        }, "invalid_answers");
      }),
  },
  "/audits/:id/writing": {
    POST: (req, { deps, params }) =>
      auditTask(req, deps, params.id!, parseWritingTask, async (record, text, { data, llm }) => {
        if (record.writing) return record;
        requireOpen(record, "C", now(deps));
        const { rubrics, auditPrompts } = deps.content;
        const prompt = auditPrompts.writing;
        const task = record.tasks.writing;
        const score = await scoreWriting({ llm, prompt, rubric: rubrics.writing, task, text, signal: AbortSignal.timeout(AUDIT_DEADLINE_MS) });
        const at = now(deps);
        const result = { taskId: task.id, at: at.toISOString(), text, ...score, promptVersion: prompt.version, rubricVersion: rubrics.writing.version, model: prompt.model };
        return data.updateAudit(record.id, (r) => addWriting(r, result, at));
      }),
  },
  "/audits/:id/report": {
    // Sonnet writes the report from what the core counted; its Targets go into the queue. The report
    // is stored first, so that asking again after a failure only applies it.
    POST: (_req, { deps, params }) =>
      withData(deps, "audit report not stored", async (data) => {
        const found = await data.readAudit(params.id!);
        if (!found) return json({ error: "not_found" }, 404);
        return auditConflicts(async () => {
          const record = found.report ? found : await reportedAudit(deps, data, found);
          if (record instanceof Response) return record;
          await applyReport(deps, data, record);
          return auditBody(record, deps, 201);
        });
      }),
  },
  "/thresholds": {
    // The Learner takes over a promotion threshold, for example one an audit proposed.
    POST: (req, { deps }) =>
      withData(deps, "threshold not stored", async (data) => {
        const change = await readPractice(req, deps, parseThreshold, "invalid_threshold");
        if (change instanceof Response) return change;
        const { settings } = await data.updateState((s) => ({ ...s, settings: { ...s.settings, thresholds: { ...s.settings.thresholds, [change.code]: change.threshold } } }));
        return json({ settings } satisfies SettingsResponse, 201);
      }),
  },
  "/reading/narrators": {
    // LibriVox recordings of a book: ?title=…&author=…
    GET: async (req, { deps }) => {
      if (!deps.narrators) return json({ error: "catalogue_not_configured" }, 503);
      const query = new URL(req.url).searchParams;
      const title = query.get("title")?.trim() ?? "";
      const author = query.get("author")?.trim() ?? "";
      if (title === "" || title.length > 300 || author.length > 300) return json({ error: "invalid_query" }, 400);
      try {
        return json({ recordings: await deps.narrators.find(title, author) });
      } catch (error) {
        console.warn("reading: LibriVox search failed", String(error));
        return json({ error: "catalogue_unavailable" }, 502);
      }
    },
  },
  "/reading/narrators/:n": {
    // One recording with its sections, to choose which of them to match.
    GET: async (_req, { deps, params }) => {
      if (!deps.narrators) return json({ error: "catalogue_not_configured" }, 503);
      try {
        const recording = await deps.narrators.recording(Number(params.n));
        return recording ? json(recording) : json({ error: "not_found" }, 404);
      } catch (error) {
        console.warn("reading: LibriVox recording not read", String(error));
        return json({ error: "catalogue_unavailable" }, 502);
      }
    },
  },
  "/reading/books/:id/narrator": {
    GET: (_req, { deps, params }) => withReading(deps, async (reading) => json((await reading.narrator(params.id!)) satisfies NarratorResponse)),
    // Chooses a recording, or asks for more sections of the one chosen before.
    POST: (req, { deps, params }) =>
      withReading(deps, async (reading) => {
        if (!deps.narrators) return json({ error: "catalogue_not_configured" }, 503);
        const body = await readJson(req);
        if ("error" in body) return json({ error: body.error }, body.status);
        const choice = parseNarratorChoice(body.value);
        if (!choice) return json({ error: "invalid_narrator" }, 400);
        const { request: before, status } = await reading.narrator(params.id!);
        const same = before?.recording === choice.recording;
        let details;
        try {
          details = same ? before : await deps.narrators.recording(choice.recording);
        } catch (error) {
          console.warn("reading: LibriVox recording not read", String(error));
          return json({ error: "catalogue_unavailable" }, 502);
        }
        if (!details) return json({ error: "not_found" }, 404);
        const { recording, title, readers, sections } = details;
        const done = status?.recording === recording ? status.sections : {};
        // A section that failed is tried again when it is asked for again.
        const isDone = (n: number) => Object.hasOwn(done, n) && done[n]!.error === undefined;
        const asked = new Set([...(same ? before.wanted.filter((n) => !Object.hasOwn(done, n)) : []), ...choice.wanted]);
        const wanted = sections.map((s) => s.number).filter((n) => asked.has(n) && !isDone(n));
        if (!wanted.some((n) => choice.wanted.includes(n))) return json({ request: before, status } satisfies NarratorResponse);
        const request = { recording, title, readers, sections, wanted, requestedAt: now(deps).toISOString() };
        await reading.requestNarrator(params.id!, request);
        return json({ request, status } satisfies NarratorResponse, 201);
      }),
  },
  "/reading/books/:id/narrator/:n": {
    GET: (_req, { deps, params }) => withReading(deps, async (reading) => passOn(await reading.narratedChapter(params.id!, Number(params.n)))),
  },
  "/reading/translate": {
    // What a tapped word means in its sentence. Nothing is stored: the Learner decides what to keep.
    POST: async (req, { deps }) => {
      if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
      const request = await readPractice(req, deps, parseTranslationRequest, "invalid_word");
      if (request instanceof Response) return request;
      try {
        const translation = await translateWord({ llm: deps.llm, prompt: deps.content.translationPrompt, request, signal: AbortSignal.timeout(LLM_DEADLINE_MS) });
        return json({ translation, ipa: lexiconIpa(request.word.replaceAll("’", "'"), deps.content.lexicon) ?? null } satisfies TranslationResponse, 201);
      } catch (error) {
        return llmFailure(error, "word not translated");
      }
    },
  },
  "/reading/translate/sentence": {
    // What a whole sentence means. Nothing is stored either.
    POST: async (req, { deps }) => {
      if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
      const request = await readPractice(req, deps, parseSentenceRequest, "invalid_sentence");
      if (request instanceof Response) return request;
      try {
        return json({ translation: await translateSentence({ llm: deps.llm, prompt: deps.content.sentencePrompt, request, signal: AbortSignal.timeout(LLM_DEADLINE_MS) }) }, 201);
      } catch (error) {
        return llmFailure(error, "sentence not translated");
      }
    },
  },
  "/reading/questions": {
    // Three questions about what was just read.
    POST: async (req, { deps }) => {
      if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
      const text = await readPractice(req, deps, parseQuestionsRequest, "invalid_text");
      if (text instanceof Response) return text;
      try {
        return json({ questions: await writeQuestions({ llm: deps.llm, prompt: deps.content.questionsPrompt, text, signal: AbortSignal.timeout(LLM_DEADLINE_MS) }) } satisfies QuestionsResponse, 201);
      } catch (error) {
        return llmFailure(error, "no comprehension questions");
      }
    },
  },
  "/reading/checks": {
    // The answers of a Comprehension Check: the core marks choices, Claude the Learner's own words.
    POST: async (req, { deps }) => {
      const check = await readPractice(req, deps, parseCheckAnswers, "invalid_check");
      if (check instanceof Response) return check;
      let results;
      try {
        results = await markAnswers({ llm: deps.llm ?? null, prompt: deps.content.marksPrompt, check, signal: AbortSignal.timeout(LLM_DEADLINE_MS) });
      } catch (error) {
        return llmFailure(error, "comprehension answers not marked");
      }
      let reading: LearnerReading | null = null;
      try {
        reading = (await deps.data?.updateReading((r) => addReadingCheck(r, check, results, now(deps)))) ?? null;
      } catch (error) {
        console.warn("data: comprehension check not stored", String(error));
      }
      return json({ results, reading } satisfies CheckAnswersResponse, 201);
    },
  },
  "/reading/progress": {
    // Where the Learner is in each book, reading time and words, and the results of checks.
    GET: (_req, { deps }) => withData(deps, "reading log not read", async (data) => json({ reading: await data.readReading() } satisfies ReadingResponse)),
    POST: (req, { deps }) =>
      withData(deps, "reading not logged", async (data) => {
        const report = await readPractice(req, deps, (body) => parseReadingReport(body, now(deps)), "invalid_report");
        if (report instanceof Response) return report;
        return json({ reading: await data.updateReading((r) => addReadingReport(r, report, now(deps))) } satisfies ReadingResponse, 201);
      }),
  },
  "/vocabulary": {
    GET: (_req, { deps }) => withData(deps, "vocabulary not read", async (data) => json({ vocabulary: await data.readVocabulary() } satisfies VocabularyResponse)),
    POST: (req, { deps }) => changeVocabulary(req, deps, parseNewVocabulary, (v, word) => addVocabulary(v, word, now(deps))),
  },
  "/vocabulary/remove": {
    POST: (req, { deps }) => changeVocabulary(req, deps, parseVocabularyRemoval, removeVocabulary),
  },
  "/vocabulary/reviews": {
    // The Learner's own grade of one card; FSRS sets when the word comes back.
    POST: (req, { deps }) => changeVocabulary(req, deps, parseVocabularyReview, (v, review) => reviewVocabulary(v, review, now(deps))),
  },
  // Opened as a page: Access signs the owner in on the way, then we go back to the app.
  "/login": {
    GET: (_req, { deps }) => Response.redirect(deps.config.appUrl.href, 302),
  },
};

/** The audit with its diagnosis linked as soon as one is completed. */
async function withLinkedDiagnosis(data: DataStore, id: string): Promise<AuditRecord | null> {
  const record = await data.readAudit(id);
  if (!record || record.diagnosisId !== null) return record;
  const { diagnoses } = await data.readState();
  return linkDiagnosis(record, diagnoses) === record ? record : data.updateAudit(id, (r) => linkDiagnosis(r, diagnoses));
}

function auditBody(record: AuditRecord, deps: Deps, status = 200): Response {
  return json({ audit: auditView(record, now(deps)) } satisfies AuditResponse, status);
}

/** Runs a step of an audit; one that is not allowed now is a 409. */
async function auditConflicts(run: () => Promise<Response>, invalid = "invalid_task"): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AuditConflict) return json({ error: "audit_conflict", details: error.message }, 409);
    if (error instanceof InvalidSubmission) return json({ error: invalid, details: error.message }, 400);
    throw error;
  }
}

/** A task of an audit that Claude writes or judges: reads the body and the audit, and answers with the audit after `run`. */
async function auditTask<T extends object | string>(
  req: Request,
  deps: Deps,
  id: string,
  parse: (body: unknown) => T,
  run: (record: AuditRecord, task: T, on: { data: DataStore; llm: Llm }) => Promise<AuditRecord | null>,
): Promise<Response> {
  return withData(deps, "audit task not stored", async (data) => {
    const { llm } = deps;
    if (!llm) return json({ error: "llm_not_configured" }, 503);
    const task = await readPractice(req, deps, parse, "invalid_task");
    if (task instanceof Response) return task;
    const record = await withLinkedDiagnosis(data, id);
    if (!record) return json({ error: "not_found" }, 404);
    return auditConflicts(async () => {
      try {
        const next = await run(record, task, { data, llm });
        return next ? auditBody(next, deps, 201) : json({ error: "not_found" }, 404);
      } catch (error) {
        if (error instanceof LlmError) return llmFailure(error, "audit task");
        throw error;
      }
    });
  });
}

/** The grammar questions of an audit count for the Grammar Profile, once: the day is the one of the last answers. */
async function saveProbeGrammar(deps: Deps, data: DataStore, record: AuditRecord): Promise<void> {
  const stages = record.probes.grammar;
  const items = probeGrammarCounts(stages);
  if (Object.keys(items).length === 0) return;
  await data.saveGrammarRecord({ ...grammarMeta(deps, `${record.id}-grammar`), createdAt: stages.at(-1)!.answeredAt!, source: "audit", items });
}

/** The audit with a new report, stored; a Response when there can be none now. */
async function reportedAudit(deps: Deps, data: DataStore, record: AuditRecord): Promise<AuditRecord | Response> {
  requireAllParts(record);
  if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
  // While days or diagnoses are being counted again, the numbers would be too low; each request counts a little more.
  const state = await data.recount();
  if (state.recount) return json({ error: "still_counting" }, 409);
  const at = now(deps);
  const { catalogue } = deps;
  const [audits, grammarDays, grammarTargets, readingLog] = await Promise.all([data.readAudits(), data.readGrammar(), data.readGrammarTargets(), data.readReading()]);
  // The UTC day: near midnight the last week may be a day off, which does not matter for an indicative number.
  const reading = readingStats(readingLog, at.toISOString().slice(0, 10));
  const compared = effectivenessDue(catalogue, state.diagnoses) ? comparedDiagnoses(catalogue, state.diagnoses) : null;
  const freeSpeech = compared ? await data.freeSpeechCounts([...compared.baseline, compared.latest]) : {};
  const profile = errorProfile(catalogue, state, at);
  const grammar = grammarProfile(deps.content.grammar, grammarDays, at);
  const facts = reportFacts({ record, audits, profile, grammar, effectiveness: effectiveness({ catalogue, diagnoses: state.diagnoses, freeSpeech, targets: state.targets }), reading });
  const choices = reportChoices({ catalogue, profile, targets: state.targets, settings: state.settings, grammar, grammarTargets, now: at });
  const prompt = deps.content.auditPrompts.report;
  try {
    const text = await writeReport({ llm: deps.llm, prompt, facts, choices, signal: AbortSignal.timeout(AUDIT_DEADLINE_MS) });
    const report = { ...facts, at: at.toISOString(), promptVersion: prompt.version, model: prompt.model, text };
    return (await data.updateAudit(record.id, (r) => withReport(r, report, at))) ?? json({ error: "not_found" }, 404);
  } catch (error) {
    if (error instanceof LlmError) return llmFailure(error, "audit report");
    throw error;
  }
}

/** Puts the report's Targets into the queue and marks the audit as completed; a completed one is left alone, so old Targets never come back. */
async function applyReport(deps: Deps, data: DataStore, { id, createdAt, report }: AuditRecord): Promise<void> {
  if ((await data.readAudits()).audits.some((a) => a.id === id && a.completedAt !== null)) return;
  const at = now(deps);
  await data.updateState((s) => ({ ...s, targets: applyReportTargets(s.targets, report!) }));
  const grammar = grammarProfile(deps.content.grammar, await data.readGrammar(), at);
  await data.updateGrammarTargets((t) => applyReportGrammarTargets(t, report!, grammar, at));
  await data.updateAudits((a) => completeAudit(withAudit(a, { id, createdAt }), id, report!.levels, at));
}

/** The body of a practice request, read with its parser; a Response when it is refused. */
async function readPractice<T extends object | string>(req: Request, deps: Deps, parse: (body: unknown, catalogue: Catalogue) => T, invalid = "invalid_session"): Promise<T | Response> {
  const body = await readJson(req);
  if ("error" in body) return json({ error: body.error }, body.status);
  try {
    return parse(body.value, deps.catalogue);
  } catch (error) {
    if (error instanceof InvalidSubmission) return json({ error: invalid, details: error.message }, 400);
    throw error;
  }
}

/** Adds or removes a word, and answers with the changed list. */
function changeWords<T extends object | string>(req: Request, deps: Deps, parse: (body: unknown) => T, change: (words: LearnerWords, value: T) => LearnerWords): Promise<Response> {
  return withData(deps, "word list not changed", async (data) => {
    const value = await readPractice(req, deps, parse, "invalid_word");
    if (value instanceof Response) return value;
    try {
      return json({ words: await data.updateWords((words) => change(words, value)) } satisfies WordsResponse, 201);
    } catch (error) {
      if (error instanceof InvalidSubmission) return json({ error: "list_full", details: error.message }, 409);
      throw error;
    }
  });
}

/** Changes the Vocabulary List, and answers with it. */
function changeVocabulary<T extends object | string>(req: Request, deps: Deps, parse: (body: unknown) => T, change: (vocabulary: LearnerVocabulary, value: T) => LearnerVocabulary): Promise<Response> {
  return withData(deps, "vocabulary not changed", async (data) => {
    const value = await readPractice(req, deps, parse, "invalid_word");
    if (value instanceof Response) return value;
    try {
      return json({ vocabulary: await data.updateVocabulary((v) => change(v, value)) } satisfies VocabularyResponse, 201);
    } catch (error) {
      if (error instanceof InvalidSubmission) return json({ error: "list_full", details: error.message }, 409);
      throw error;
    }
  });
}

/** Remembers that an exercise was done. Claude has answered by now, so a failure only means that it may come up again soon. */
async function doneNow(deps: Deps, list: "situations" | "cards", id: string): Promise<LearnerSpeaking | null> {
  if (!deps.data) return null;
  try {
    return await deps.data.updateSpeaking((s) => markDone(s, list, id, now(deps)));
  } catch (error) {
    console.warn("data: speaking exercise not marked as done", String(error));
    return null;
  }
}

/** Changes the stored Targets with a round card or its assessment, and answers with where they stand. */
async function roundResponse(
  deps: Deps,
  data: DataStore,
  at: Date,
  change: (targets: LearnerState["targets"], context: Parameters<typeof recordCard>[2]) => RoundOutcome,
): Promise<Response> {
  let outcome: RoundOutcome | null = null;
  const { targets, settings } = await data.updateState((s) => {
    outcome = change(s.targets, { catalogue: deps.catalogue, sets: deps.content.sets, settings: s.settings, lexicon: deps.content.lexicon, now: at });
    return { ...s, targets: outcome.targets };
  });
  const { session, promotion } = outcome!;
  return json({ session, promotion, targets: targetViews(deps.catalogue, targets, settings) } satisfies RoundResponse, 201);
}

/** Body of `GET /state`: the stored state and what is derived from it at this moment. */
function stateBody(state: LearnerState, deps: Deps): StateResponse {
  const at = now(deps);
  const passageVersion = deps.content.passage.version;
  return {
    state,
    azureUsage: azureUsage(state, at),
    errorProfile: errorProfile(deps.catalogue, state, at),
    targets: targetViews(deps.catalogue, state.targets, state.settings),
    parkedTargets: parkedTargets(state, deps.catalogue, at),
    openDiagnosis: [...state.diagnoses].reverse().find((d) => isResumable(d, at) && d.passageVersion === passageVersion) ?? null,
    nextDiagnosis: nextDiagnosis(state.diagnoses, passageVersion, at),
    trend: diagnosisTrend(deps.catalogue, state.diagnoses),
  };
}

/**
 * A diagnosis record with its Fresh Passage. If the passage cannot be read
 * (missing or unreadable), the diagnosis goes on without it: the Fresh
 * Passage is dropped from its plan and the record written back, so it does
 * not fail again on every request.
 */
async function withFresh(
  data: DataStore,
  found: { record: DiagnosisRecord; sha: string },
): Promise<{ record: DiagnosisRecord; sha: string; fresh: FreshPassage | null }> {
  const ref = found.record.plan.fresh;
  if (!ref) return { ...found, fresh: null };
  const fresh = await data.readFreshPassage(ref.id);
  if (fresh) return { ...found, fresh };
  console.warn("fresh passage: cannot be read, the diagnosis goes on without it", ref.id);
  const record: DiagnosisRecord = {
    ...found.record,
    plan: { ...found.record.plan, fresh: null, keepRecording: null },
    done: { ...found.record.done, freshChunks: [] },
    freshChecks: [],
  };
  return { record, sha: await data.writeDiagnosis(record, found.sha), fresh: null };
}

/** Diagnoses with audio in the data repo. If that cannot be read, those that were meant to have it. */
async function storedRecordings(deps: Deps, state: LearnerState): Promise<string[]> {
  if (!deps.recordings || !state.settings.keepRecordings) return [];
  try {
    return await deps.recordings.list();
  } catch (error) {
    console.warn("recordings: not listed", String(error));
    return state.diagnoses.filter((d) => d.recording !== null).map((d) => d.id);
  }
}

/**
 * Deletes recordings nobody will rate: of diagnoses never completed, or that
 * lost their Fresh Passage. A failure only leaves them for the next time.
 */
async function dropAbandonedRecordings(deps: Deps, state: LearnerState, stored: readonly string[]): Promise<void> {
  const wanted = new Set(state.diagnoses.filter((d) => d.completedAt !== null && d.recording !== null).map((d) => d.id));
  try {
    for (const id of stored) if (!wanted.has(id)) await deps.recordings?.remove(id);
  } catch (error) {
    console.warn("recordings: abandoned ones not deleted", String(error));
  }
}

/** Keeps one chunk's audio, unless the Learner has opted out, also if they do so while it is being saved. */
async function keepRecording(deps: Deps, data: DataStore, id: string, index: number, wav: Uint8Array): Promise<void> {
  const keeps = async () => (await data.readState()).settings.keepRecordings;
  if (!deps.recordings || !(await keeps())) return;
  await deps.recordings.save(id, `fresh-${index + 1}`, wav);
  if (!(await keeps())) await deps.recordings.remove(id);
}

/** The record with the texts to read; the Fresh Passage is read from storage unless the caller has it. */
async function diagnosisBody(
  diagnosis: DiagnosisRecord,
  deps: Deps,
  data: DataStore,
  fresh?: FreshPassage | null,
): Promise<DiagnosisResponse> {
  const { passage } = deps.content;
  const ref = diagnosis.plan.fresh;
  const text = ref ? (fresh ?? (await data.readFreshPassage(ref.id))) : null;
  if (ref && !text) throw new Error(`Fresh Passage ${ref.id} is missing`);
  return {
    diagnosis,
    passage: { version: passage.version, title: passage.title, chunks: passage.chunks.map((c) => c.text) },
    fresh: text && { title: text.title, chunks: text.chunks.map((c) => c.text) },
  };
}

/** The answer when Claude gave nothing usable; any other error is thrown on. */
function llmFailure(error: unknown, what: string): Response {
  if (!(error instanceof LlmError)) throw error;
  console.warn(`llm: ${what}`, error.message);
  return json({ error: "llm_unavailable" }, 502);
}

type RangeChange = (range: LearnerRange, context: PickContext) => LearnerRange;

/** Applies a change to the Learner's range, fills free places and answers with what the app shows. */
async function changeRange(deps: Deps, data: DataStore, change: RangeChange): Promise<Response> {
  const context = await pickContext(deps, data);
  const range = await data.updateRange((r) => refreshRange(change(r, context), context));
  return json({ range: rangeView(range, context.catalogue, context.now) } satisfies RangeResponse);
}

/** An item on the same form as an active Grammar Target waits. */
async function pickContext(deps: Deps, data: DataStore): Promise<PickContext> {
  const { active } = await data.readGrammarTargets();
  return { catalogue: deps.content.range, now: now(deps), activeGrammar: active.map((t) => t.code) };
}

/** A change to one Focus Item: `{ code }`. One that has left the focus meanwhile changes nothing. */
function focusItemRoute(req: Request, deps: Deps, what: string, change: (range: LearnerRange, code: string, context: PickContext) => LearnerRange): Promise<Response> {
  return withData(deps, what, async (data) => {
    const body = await readJson(req);
    if ("error" in body) return json({ error: body.error }, body.status);
    const code = (body.value as { code?: unknown } | null)?.code;
    const item = deps.content.range.items.find((i) => i.code === code);
    if (!item) return json({ error: "invalid_item" }, 400);
    return changeRange(deps, data, (r, context) => change(r, item.code, context));
  });
}

async function grammarBody(deps: Deps, data: DataStore, grammar: LearnerGrammar, status = 200): Promise<Response> {
  const at = now(deps);
  const catalogue = deps.content.grammar;
  const profile = grammarProfile(catalogue, grammar, at);
  const targets = await data.updateGrammarTargets((t) => selectGrammarTargets(t, profile, at));
  const parked = parkedGrammar(targets, grammar.days, catalogue, at);
  return json(
    {
      profile,
      targets: grammarTargetViews(catalogue, targets),
      parked,
      start: grammarForStart(targets, parked.due, at),
      trend: grammarTrend(catalogue, grammar, at),
    } satisfies GrammarResponse,
    status,
  );
}

/** A request about exercises that only Claude can answer: nothing is stored. */
async function grammarExercise(req: Request, deps: Deps, run: (body: unknown, llm: Llm) => Promise<object>): Promise<Response> {
  if (!deps.llm) return json({ error: "llm_not_configured" }, 503);
  const body = await readJson(req);
  if ("error" in body) return json({ error: body.error }, body.status);
  try {
    return json(await run(body.value, deps.llm), 201);
  } catch (error) {
    if (error instanceof InvalidSubmission) return json({ error: "invalid_exercise", details: error.message }, 400);
    return llmFailure(error, "grammar exercise");
  }
}

function grammarMeta(deps: Deps, id: string) {
  return { id, learnerId: deps.config.learnerId, schemaVersion: SCHEMA_VERSION, createdAt: now(deps).toISOString(), catalogueVersion: deps.content.grammar.version } as const;
}

function scenarioWriter(deps: Deps, llm: Llm) {
  return { llm, prompt: deps.content.scenarioPrompt, newId: () => newId(deps), now: now(deps), signal: AbortSignal.timeout(LLM_DEADLINE_MS) };
}

/** How long the Learner waits for a short answer from Claude. */
const LLM_DEADLINE_MS = 20_000;

/** A whole conversation takes longer to go through, and the Learner can go on meanwhile. */
const ANALYSIS_DEADLINE_MS = 60_000;

/** Questions, scores and the report of an audit; the app waits, and phones give a request up after 60 s. */
const AUDIT_DEADLINE_MS = 55_000;

/** A set of exercises, with a second try; meanwhile the Learner reads the explanation. */
const GRAMMAR_ITEMS_DEADLINE_MS = 45_000;

/** How long starting a diagnosis waits for its Fresh Passage before going on without one. */
const FRESH_PASSAGE_DEADLINE_MS = 25_000;

/** Throws when there is no Llm, so callers decide what a missing Fresh Passage means. */
function freshPassage(deps: Deps, data: DataStore, at: Date, signal?: AbortSignal): Promise<FreshPassage> {
  if (!deps.llm) return Promise.reject(new Error("llm_not_configured"));
  const { passage, lexicon, freshPrompt } = deps.content;
  return generateFreshPassage({
    llm: deps.llm,
    prompt: freshPrompt,
    data,
    catalogue: deps.catalogue,
    lexicon,
    passage,
    id: newId(deps),
    learnerId: deps.config.learnerId,
    now: at,
    ...(signal ? { signal } : {}),
  });
}

/** Runs a handler that needs the data repo; storage failures are a 502. */
async function withData(deps: Deps, what: string, run: (data: DataStore) => Promise<Response>): Promise<Response> {
  if (!deps.data) return json({ error: "storage_not_configured" }, 503);
  try {
    return await run(deps.data);
  } catch (error) {
    console.warn(`data: ${what}`, String(error));
    return json({ error: "storage_unavailable" }, 502);
  }
}

/** Runs a Reading Room handler with its store; storage failures are a 502, as for Attempts. */
async function withReading(deps: Deps, run: (reading: ReadingStore) => Promise<Response>): Promise<Response> {
  if (!deps.reading) return json({ error: "storage_not_configured" }, 503);
  try {
    return await run(deps.reading);
  } catch (error) {
    console.warn("reading: storage failed", String(error));
    return json({ error: "storage_unavailable" }, 502);
  }
}

/** A book or diagnosis id. */
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * The route for a path: exact paths first, then patterns where `:id` is a
 * book id and `:n` a number (numbered n0, n1… in the params).
 */
function matchRoute(pathname: string): { pattern: string; params: Record<string, string> } | null {
  if (routes[pathname]) return { pattern: pathname, params: {} };
  const parts = pathname.split("/");
  for (const pattern of Object.keys(routes)) {
    const want = pattern.split("/");
    if (want.length !== parts.length || !pattern.includes(":")) continue;
    const params: Record<string, string> = {};
    let numbers = 0;
    const ok = want.every((w, i) => {
      const part = parts[i]!;
      if (w === ":id") return ID.test(part) && ((params.id = part), true);
      if (w === ":n") return /^\d{1,6}$/.test(part) && ((params[`n${numbers++}`] = part), true);
      return w === part;
    });
    if (ok) {
      // A single number is also `n`.
      if (numbers === 1) params.n = params.n0!;
      return { pattern, params };
    }
  }
  return null;
}

function now(deps: Deps): Date {
  return deps.now?.() ?? new Date();
}

function newId(deps: Deps): string {
  return (deps.newId ?? (() => crypto.randomUUID()))();
}

/** This month's Azure usage, or null when the data repo is not set up or not reachable. */
async function currentUsage(deps: Deps): Promise<AzureUsage | null> {
  if (!deps.data) return null;
  try {
    return azureUsage(await deps.data.readState(), now(deps));
  } catch (error) {
    console.warn("data: usage not read", String(error));
    return null;
  }
}

async function readJson(
  req: Request,
  maxBytes: number = MAX_BODY_BYTES,
): Promise<{ value: unknown } | { error: string; status: number }> {
  const type = req.headers.get("Content-Type") ?? "";
  if (!/^application\/json\s*(;|$)/i.test(type)) return { error: "unsupported_media_type", status: 415 };
  const declared = Number(req.headers.get("Content-Length") ?? "0");
  if (declared > maxBytes) return { error: "too_large", status: 413 };
  const text = await req.text();
  if (new TextEncoder().encode(text).length > maxBytes) return { error: "too_large", status: 413 };
  try {
    return { value: JSON.parse(text) as unknown };
  } catch {
    return { error: "invalid_json", status: 400 };
  }
}

/** A JSON body that is stored as it is. Only its size and first byte are looked at: see reading-store.ts. */
async function readBytes(req: Request, maxBytes: number): Promise<{ bytes: Uint8Array } | { error: string; status: number }> {
  if (!/^application\/json\s*(;|$)/i.test(req.headers.get("Content-Type") ?? "")) return { error: "unsupported_media_type", status: 415 };
  if (Number(req.headers.get("Content-Length") ?? "0") > maxBytes) return { error: "too_large", status: 413 };
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > maxBytes) return { error: "too_large", status: 413 };
  return bytes[0] === 0x7b ? { bytes } : { error: "invalid_json", status: 400 };
}

/** A stored JSON file, sent on as it arrives. */
function passOn(file: ReadableStream | Uint8Array<ArrayBuffer> | null): Response {
  return file ? new Response(file, { headers: { "Content-Type": "application/json; charset=utf-8" } }) : json({ error: "not_found" }, 404);
}

async function readWav(req: Request): Promise<{ wav: Uint8Array } | { error: string; status: number }> {
  if (!/^audio\/wav\s*(;|$)/i.test(req.headers.get("Content-Type") ?? "")) return { error: "unsupported_media_type", status: 415 };
  if (Number(req.headers.get("Content-Length") ?? "0") > MAX_WAV_BYTES) return { error: "too_large", status: 413 };
  const wav = new Uint8Array(await req.arrayBuffer());
  if (wav.length > MAX_WAV_BYTES) return { error: "too_large", status: 413 };
  const tag = (at: number) => String.fromCharCode(...wav.subarray(at, at + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return { error: "invalid_audio", status: 400 };
  return { wav };
}

/** The Worker's HTTP API. Every route needs the owner's Access JWT; preflights are the exception. */
export async function handle(req: Request, deps: Deps): Promise<Response> {
  const allowedOrigin = corsOrigin(req, deps.config.appUrl.origin);

  if (req.method === "OPTIONS") {
    // Browsers send preflights without credentials, so they cannot carry the JWT.
    if (!allowedOrigin) return json({ error: "forbidden" }, 403);
    return withCors(
      new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
        },
      }),
      allowedOrigin,
    );
  }

  let res: Response;
  try {
    res = await route(req, deps);
  } catch (error) {
    // Still JSON with CORS headers, so the app can tell a server error from being offline.
    console.error("worker: unhandled error", String(error));
    res = json({ error: "internal_error" }, 500);
  }
  return withCors(res, allowedOrigin);
}

async function route(req: Request, deps: Deps): Promise<Response> {
  const token = accessToken(req);
  const identity = token ? await deps.verifier.verify(token) : null;
  if (!token) console.warn("access: no token on the request");
  if (!identity || identity.email.toLowerCase() !== deps.config.ownerEmail.toLowerCase()) {
    if (identity) console.warn("access: signed-in email is not OWNER_EMAIL");
    return json({ error: "forbidden" }, 403);
  }

  const match = matchRoute(new URL(req.url).pathname);
  if (!match) return json({ error: "not_found" }, 404);
  const handler = routes[match.pattern]![req.method];
  if (!handler) return json({ error: "method_not_allowed" }, 405);
  // Counted per route pattern, so every book shares one limit.
  const endpoint = `${req.method} ${match.pattern}`;
  let limit;
  try {
    limit = await deps.limiter.take(endpoint);
  } catch (error) {
    // Fail closed: without the counter there is no cost guard.
    console.error("limits: counter unavailable", String(error));
    return json({ error: "limits_unavailable" }, 503);
  }
  if (!limit.allowed) {
    console.warn("limits: daily limit reached", endpoint, limit.limit);
    return json({ error: "daily_limit", limit: limit.limit }, 429);
  }
  return handler(req, { email: identity.email, deps, params: match.params });
}

/** The 500 for a Worker without its settings, readable by the app so it can say so. */
export function notConfigured(req: Request, appUrl: string | undefined): Response {
  let appOrigin: string | null = null;
  try {
    appOrigin = appUrl ? new URL(appUrl).origin : null;
  } catch {
    // No usable APP_URL: no CORS headers.
  }
  return withCors(json({ error: "not_configured" }, 500), corsOrigin(req, appOrigin));
}

function corsOrigin(req: Request, appOrigin: string | null): string | null {
  const origin = req.headers.get("Origin");
  return origin !== null && origin === appOrigin ? origin : null;
}

function accessToken(req: Request): string | null {
  const header = req.headers.get("Cf-Access-Jwt-Assertion");
  if (header) return header;
  const cookie = req.headers.get("Cookie") ?? "";
  for (const pair of cookie.split(";")) {
    const [name, ...value] = pair.trim().split("=");
    if (name === "CF_Authorization") return value.join("=") || null;
  }
  return null;
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

/** On every response: nothing is cached, sniffed, framed or leaked in a Referer. */
const SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
} as const;

function withCors(res: Response, origin: string | null): Response {
  // Response.redirect() gives immutable headers, so copy before changing.
  const out = new Response(res.body, res);
  out.headers.append("Vary", "Origin");
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) out.headers.set(name, value);
  if (origin) {
    out.headers.set("Access-Control-Allow-Origin", origin);
    out.headers.set("Access-Control-Allow-Credentials", "true");
  }
  return out;
}
