export {
  attemptFromAzure,
  heardInstead,
  isWeak,
  ScoringError,
  weakPhonemes,
  WEAK_PHONEME_SCORE,
  type Attempt,
  type AttemptScores,
  type PhonemeAlternative,
  type PhonemeScore,
  type ScoringFailure,
  type WordErrorType,
  type WordScore,
} from "./attempt";
export { errorFrequency, MIN_OPPORTUNITIES, type ItemCounts } from "./error-profile";
export { SCHEMA_VERSION, type SessionInfo } from "./session";
