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
export {
  AZURE_EN_US_CONSONANTS,
  AZURE_EN_US_PHONEMES,
  AZURE_EN_US_VOWELS,
  VOICED_CONSONANTS,
  isPhoneme,
  isVowel,
  parseIpa,
  parsePronunciation,
  type Consonant,
  type Phoneme,
  type Segment,
  type Stress,
  type Vowel,
} from "./phonemes";
export { ContentError } from "./content/reader";
export {
  AREAS,
  PRIORITIES,
  PRIORITY_WEIGHT,
  catalogueItem,
  loadCatalogue,
  type Area,
  type Catalogue,
  type CatalogueItem,
  type Detector,
  type Example,
  type FunctionWordDetector,
  type Measure,
  type MinimalPair,
  type PassageAnnotation,
  type PhonemeDetector,
  type PhonemeRule,
  type Priority,
  type Selector,
  type Signal,
  type SignalType,
  type UtteranceDetector,
  type WordPairDetector,
  type WordStressDetector,
} from "./content/catalogue";
export { loadWordList, type WordList, type WordListEntry, type WordTag } from "./content/word-list";
export { loadLexicon, missingWords, pronunciations, wordsOf, type Lexicon } from "./content/lexicon";
export { checkLexiconCoverage, compareWithLexicon } from "./content/coverage";
export { phonemeOpportunities } from "./detector";
