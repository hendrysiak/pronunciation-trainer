import type { DiagnosisRecord, DiagnosisSummary, FreshCheck } from "./diagnosis";
import type { ErrorProfile } from "./error-profile";
import type { AzureUsage, LearnerState } from "./records";
import type { TipRecord } from "./feedback";
import type { RangeView } from "./focus";
import type { NextDiagnosis, TrendSeries } from "./trend";
import type { ParkedTargets } from "./target-checks";
import type { LearnerWords } from "./word-reviews";
import type { Promotion, Settings, TargetCheck, TargetSession, TargetView } from "./targets";

/** Version of every stored record's shape. Bump on a breaking change. */
export const SCHEMA_VERSION = 1;

/** Body of `GET /session`: who is signed in, and this month's Azure usage. */
export interface SessionInfo {
  learnerId: string;
  email: string;
  /** Null when the data repo is not set up or did not answer. */
  azureUsage: AzureUsage | null;
}

/** Body of `GET /state`: the stored state, with what is derived from it at the time of the request. */
export interface StateResponse {
  state: LearnerState;
  azureUsage: AzureUsage;
  errorProfile: ErrorProfile;
  /** The active Targets as the Targets screen shows them. */
  targets: TargetView[];
  /** The Targets outside the active ones, and the Target Checks due now. */
  parkedTargets: ParkedTargets;
  /** Today's unfinished Pronunciation Diagnosis, which can be resumed; null if there is none. */
  openDiagnosis: DiagnosisSummary | null;
  /** Which diagnosis comes next, and when it is due. */
  nextDiagnosis: NextDiagnosis;
  /** Completed diagnoses compared with their Baseline, one series per Diagnostic Passage version. */
  trend: TrendSeries[];
}

/** Body of `POST /diagnoses` and `PATCH /diagnoses/:id`: the record and the passage text it is read from. */
export interface DiagnosisResponse {
  diagnosis: DiagnosisRecord;
  passage: { version: number; title: string; chunks: string[] };
  /** The Fresh Passage's text, if the diagnosis has one. */
  fresh: { title: string; chunks: string[] } | null;
}

/** Body of `POST /whisper`: what Whisper heard in one Fresh Passage chunk. */
export interface WhisperResponse {
  check: FreshCheck;
}

/** Body of `PATCH /settings`. */
export interface SettingsResponse {
  settings: Settings;
}

/** Body of `POST /practice`: how the session went and where the Targets stand now. */
export interface PracticeResponse {
  session: TargetSession;
  /** Where the session moved its Target; null when it stayed on its rung. */
  promotion: Promotion;
  targets: TargetView[];
}

/** Body of `POST /practice/checks`: what the check changed. */
export interface CheckResponse {
  /** Null when the recordings said nothing about the Target: the check stays due. */
  check: TargetCheck | null;
  /** The active Targets, one that failed its check among them if there was a free place. */
  targets: TargetView[];
}

/** Body of `POST /words/reviews`. */
export interface WordReviewResponse {
  words: LearnerWords;
  /** Null when the recording is stored but the month's total could not be updated. */
  azureUsage: AzureUsage | null;
}

/** Body of `POST /practice/cards` and `POST /practice/assessment`: the session it finished, if any, and where the Targets stand. */
export interface RoundResponse {
  session: TargetSession | null;
  promotion: Promotion;
  targets: TargetView[];
}

/** Body of `POST /feedback`: the stored tip. */
export interface FeedbackResponse {
  feedback: TipRecord;
}

/** Body of `GET /range` and of every change to it. */
export interface RangeResponse {
  range: RangeView;
}

/** Body of `POST /conversation/turn`: the partner's next line, with `said` only when the Learner's punctuation was put right. */
export interface ConversationTurnResponse {
  line: string;
  said?: string;
  ended: boolean;
}
