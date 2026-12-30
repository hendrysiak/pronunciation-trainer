// Layout of the private data repo:
//   attempts/YYYY-MM-DD.jsonl  append-only, one AttemptRecord per line, grouped by UTC day
//   diagnoses/<id>.json        one Pronunciation Diagnosis, updated until it is completed
//   passages/fresh/<id>.json   one Fresh Passage, written once
//   passages/fresh-index.json  the words of every Fresh Passage, so that none is used twice
//   feedback/YYYY-MM-DD.jsonl  append-only, one TipRecord per line: Claude's tips with their prompt version
//   failures/YYYY-MM-DD.jsonl  append-only, one FailedRecordingRecord per line: why a recording got no score
//   scenarios.json            the ScenarioLibrary: scenarios Claude wrote for the Learner, and the talks held
//   range/YYYY-MM-DD.jsonl    append-only, one RangeRecord per line: an analysed conversation, by the day it was held
//   range.json                the LearnerRange: the Range Pace, the Focus Items, their queue, the Acquired Items,
//                             the latest conversation for a Second Take, and the Range Profile derived from range/
//   grammar/YYYY-MM-DD.jsonl  append-only, one GrammarRecord per line: a Grammar Check or an analysed text
//   grammar.json              the derived LearnerGrammar, apart from state.json so that neither
//                             costs the other CPU time or write conflicts
//   grammar-targets.json      the LearnerGrammarTargets: the Grammar Targets and their latest sessions
//   words.json                the LearnerWords: the Word List's reviews, own words and removed ones
//   phrases.json              the LearnerPhrases: the Phrase Sets taken and their reviews
//   speaking.json             the LearnerSpeaking: stories with the pace of each telling, and exercises done
//   audits.json               the LearnerAudits: the Skills Audits and results of tests taken elsewhere
//   audits/<id>.json          one Skills Audit, updated until its report is stored
//   vocabulary.json           the LearnerVocabulary: words from books with their sentences and reviews
//   reading.json              the LearnerReading: the place in each book, reading time and Comprehension Checks
//   practice-days.json        the LearnerPracticeDays: the days that count for the streak
//   state.json                the derived LearnerState, rewritten on every write; it keeps less of older days
import {
  AuditConflict,
  carriedFrom,
  dayOf,
  emptyAudits,
  emptyGrammar,
  emptyLibrary,
  emptyPhrases,
  emptySpeaking,
  emptyRange,
  emptyReading,
  emptyVocabulary,
  parseReading,
  parseVocabulary,
  emptyWords,
  parseAudit,
  parseAudits,
  parseLibrary,
  parsePhrases,
  parseSpeaking,
  parseWords,
  parsePracticeDays,
  practiceDaysFromAttempts,
  parseRange,
  deriveGrammar,
  deriveRangeProfile,
  diagnosisResults,
  diagnosisSummary,
  fingerprint,
  parseDiagnosis,
  parseFreshPassage,
  parseGrammar,
  noGrammarTargets,
  parseGrammarRecord,
  parseRangeRecord,
  parseGrammarTargets,
  parseRecord,
  parseState,
  refreshCounted,
  startRecount,
  isToRecount,
  withAdded,
  withDayPart,
  withDiagnosisCounted,
  emptyState,
  withDay,
  withDiagnosis,
  withGrammarDay,
  withRecords,
  type AttemptRecord,
  type AuditRecord,
  type Catalogue,
  type DiagnosisRecord,
  type DiagnosisSummary,
  type FreeSpeechCounts,
  type FreshPassage,
  type GrammarRecord,
  type LearnerAudits,
  type LearnerGrammar,
  type LearnerGrammarTargets,
  type LearnerRange,
  type LearnerState,
  type LearnerPhrases,
  type LearnerSpeaking,
  type LearnerReading,
  type LearnerVocabulary,
  type LearnerPracticeDays,
  type LearnerWords,
  type RangeRecord,
  type ScenarioLibrary,
  type TipRecord,
  type FailedRecordingRecord,
} from "@pronunciation-trainer/core";
import { WriteConflict, type Storage } from "./storage";

const ATTEMPTS = "attempts";
const DIAGNOSES = "diagnoses";
const AUDITS = "audits";
const FRESH = "passages/fresh";
export const FRESH_INDEX = "passages/fresh-index.json";
const FEEDBACK = "feedback";
const GRAMMAR_DAYS = "grammar";
const RANGE_DAYS = "range";
export const GRAMMAR = "grammar.json";
export const GRAMMAR_TARGETS = "grammar-targets.json";
const STATE = "state.json";
export const LIBRARY = "scenarios.json";
export const RANGE = "range.json";
export const WORDS = "words.json";
export const PHRASES = "phrases.json";
export const SPEAKING = "speaking.json";
export const AUDIT_INDEX = "audits.json";
export const VOCABULARY = "vocabulary.json";
export const READING = "reading.json";
export const PRACTICE_DAYS = "practice-days.json";
/** GitHub can serve the old SHA for a moment after a write: wait before the one retry. */
const RETRY_DELAY_MS = 750;
/**
 * How much of the day files one step of a recount reads, in characters, and from how many files:
 * reading and counting takes most of the 10 ms of CPU a request gets, and a request may call
 * GitHub at most 50 times.
 */
export const RECOUNT_STEP = { characters: 60_000, files: 8 };
/** Fresh Passages read at once when their index has to be made; the rest have their turn at the next ones. */
export const INDEX_STEP = 15;

export interface DataStore {
  /** Appends the records to their day files, then updates the state; state is null if only that failed. */
  appendAttempts(records: readonly AttemptRecord[]): Promise<{ state: LearnerState | null }>;
  /** The stored state. If it is lost, one with everything still to be counted is stored; `recount` does that. */
  readState(): Promise<LearnerState>;
  /**
   * The stored state; if some of it has to be counted again, after one step of
   * that. A step that cannot be stored is left for the next call.
   */
  recount(): Promise<LearnerState>;
  /** Marks the whole state to be counted again from the records, and does the first step; `recount` does the rest. */
  rebuildState(): Promise<LearnerState>;
  /**
   * Changes the stored state (read, change, write with the SHA, one retry on a
   * conflict); free Target places are filled afterwards. Returns the new state.
   */
  updateState(change: (state: LearnerState) => LearnerState): Promise<LearnerState>;
  /** A diagnosis record with the SHA to write it back with; null if there is none. */
  readDiagnosis(id: string): Promise<{ record: DiagnosisRecord; sha: string } | null>;
  /** Writes a diagnosis over `sha` (null: a new one). Throws WriteConflict if it changed since. */
  writeDiagnosis(record: DiagnosisRecord, sha: string | null): Promise<string>;
  /**
   * Changes a stored diagnosis (read, change, write with the SHA, one retry on a
   * conflict); null if there is none. An unchanged record is not written.
   */
  updateDiagnosis(id: string, change: (record: DiagnosisRecord) => DiagnosisRecord): Promise<DiagnosisRecord | null>;
  /**
   * Puts the diagnosis into the state's list (or replaces it there). A completed
   * one gets its results, counted from its stored Attempts.
   */
  listDiagnosis(record: DiagnosisRecord): Promise<LearnerState>;
  /** Fingerprints of the stored Fresh Passages, so none is served twice. */
  freshFingerprints(): Promise<Set<string>>;
  /** Stores a new Fresh Passage, first in the index and then itself; it is never rewritten. */
  saveFreshPassage(passage: FreshPassage): Promise<void>;
  readFreshPassage(id: string): Promise<FreshPassage | null>;
  /** Appends a tip to its day file. */
  saveTip(tip: TipRecord): Promise<void>;
  /** Appends the reason a recording got no score to its day file. */
  saveFailure(failure: FailedRecordingRecord): Promise<void>;
  /** The Learner's own scenarios and talks; empty if there are none yet. Throws if the file does not read. */
  readLibrary(): Promise<ScenarioLibrary>;
  /** Changes the library (read, change, write with the SHA, one retry on a conflict). Returns the new one. */
  updateLibrary(change: (library: ScenarioLibrary) => ScenarioLibrary): Promise<ScenarioLibrary>;
  /**
   * Changes the Learner's Range Pace and Focus Items, like `updateLibrary`; an
   * unchanged one is not written. Throws if the file does not read.
   */
  updateRange(change: (range: LearnerRange) => LearnerRange): Promise<LearnerRange>;
  /** The Learner's range; empty if there is none yet. Throws if the file does not read. */
  readRange(): Promise<LearnerRange>;
  /** The record with this id, of a conversation held on this day; null if there is none. */
  findRangeRecord(id: string, day: string): Promise<RangeRecord | null>;
  /** Stores a record, once however often it is sent. `updateRange` counts it. */
  saveRangeRecord(record: RangeRecord): Promise<void>;
  /** Counts the Range Profile again from every stored record; the Focus Items and the pace stay as they are. */
  rebuildRange(): Promise<LearnerRange>;
  /** The Learner's grammar; empty if there is none yet, rebuilt from the records if it does not read. */
  readGrammar(): Promise<LearnerGrammar>;
  /** The record with this id stored on this day; null if there is none. */
  findGrammarRecord(id: string, day: string): Promise<GrammarRecord | null>;
  /** Stores a record (once, however often it is sent) and counts its day again. */
  saveGrammarRecord(record: GrammarRecord): Promise<LearnerGrammar>;
  /** Counts the Learner's grammar again from every stored record. */
  rebuildGrammar(): Promise<LearnerGrammar>;
  /** The Grammar Targets; none if there is no file yet. Throws if it does not read. */
  readGrammarTargets(): Promise<LearnerGrammarTargets>;
  /**
   * Changes the Grammar Targets (read, change, write with the SHA, one retry on
   * a conflict). A change that returns the same object writes nothing.
   */
  updateGrammarTargets(change: (targets: LearnerGrammarTargets) => LearnerGrammarTargets): Promise<LearnerGrammarTargets>;
  /** The Learner's Word List reviews; empty if there is no file yet. Throws if it does not read. */
  readWords(): Promise<LearnerWords>;
  /** Changes them, like `updateGrammarTargets`: a change that returns the same object writes nothing. */
  updateWords(change: (words: LearnerWords) => LearnerWords): Promise<LearnerWords>;
  /** The Phrase Sets taken and their reviews; empty if there is no file yet. Throws if it does not read. */
  readPhrases(): Promise<LearnerPhrases>;
  /** Changes them, like `updateWords`. */
  updatePhrases(change: (phrases: LearnerPhrases) => LearnerPhrases): Promise<LearnerPhrases>;
  /** What was done of the speaking exercises; empty before the first one. Throws if the file does not read. */
  readSpeaking(): Promise<LearnerSpeaking>;
  /** Changes it, like `updateWords`. */
  updateSpeaking(change: (speaking: LearnerSpeaking) => LearnerSpeaking): Promise<LearnerSpeaking>;
  /** The words whose meaning the Learner keeps; empty if there is no file yet. Throws if it does not read. */
  readVocabulary(): Promise<LearnerVocabulary>;
  /** Changes them, like `updateWords`. */
  updateVocabulary(change: (vocabulary: LearnerVocabulary) => LearnerVocabulary): Promise<LearnerVocabulary>;
  /** What the Learner has read; empty if there is no file yet. Throws if it does not read. */
  readReading(): Promise<LearnerReading>;
  /** Changes it, like `updateWords`. */
  updateReading(change: (reading: LearnerReading) => LearnerReading): Promise<LearnerReading>;
  /** The days that count for the streak; worked out from the Attempts if there is no file yet. Throws if it does not read. */
  readPracticeDays(): Promise<LearnerPracticeDays>;
  /** Changes them, like `updateWords`. */
  updatePracticeDays(change: (days: LearnerPracticeDays) => LearnerPracticeDays): Promise<LearnerPracticeDays>;
  /** The Skills Audits and the tests taken elsewhere; empty before the first one. Throws if the file does not read. */
  readAudits(): Promise<LearnerAudits>;
  /** Changes them, like `updateWords`. */
  updateAudits(change: (audits: LearnerAudits) => LearnerAudits): Promise<LearnerAudits>;
  /** One Skills Audit; null if there is none. Throws if it does not read. */
  readAudit(id: string): Promise<AuditRecord | null>;
  /** Stores a new Skills Audit. */
  createAudit(record: AuditRecord): Promise<void>;
  /**
   * Changes a stored audit; null if there is none. An unchanged one is not
   * written. An AuditConflict is thrown on only after a second look, because
   * right after a write GitHub can still serve the record from before it.
   */
  updateAudit(id: string, change: (record: AuditRecord) => AuditRecord): Promise<AuditRecord | null>;
  /** What the free speech of these diagnoses measured. */
  freeSpeechCounts(diagnoses: readonly Pick<DiagnosisSummary, "id" | "createdAt">[]): Promise<FreeSpeechCounts>;
}

export interface DataStoreOptions {
  /** The Error Catalogue the state's item counts are detected with. */
  catalogue: Catalogue;
  sleep?: (ms: number) => Promise<void>;
  /** The time Targets are picked at. */
  now?: () => Date;
}

export function attemptsPath(day: string): string {
  return `${ATTEMPTS}/${day}.jsonl`;
}

export function failuresPath(day: string): string {
  return `failures/${day}.jsonl`;
}

export function feedbackPath(day: string): string {
  return `${FEEDBACK}/${day}.jsonl`;
}

export function grammarPath(day: string): string {
  return `${GRAMMAR_DAYS}/${day}.jsonl`;
}

export function rangePath(day: string): string {
  return `${RANGE_DAYS}/${day}.jsonl`;
}

export function diagnosisPath(id: string): string {
  return `${DIAGNOSES}/${id}.json`;
}

export function auditPath(id: string): string {
  return `${AUDITS}/${id}.json`;
}

export function freshPassagePath(id: string): string {
  return `${FRESH}/${id}.json`;
}

export function createDataStore(storage: Storage, learnerId: string, options: DataStoreOptions): DataStore {
  const { catalogue } = options;
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  /** Records this request wrote, by their line: checked when they came in, so not again. A store lives for one request. */
  const known = new Map<string, AttemptRecord>();

  /**
   * The records of one day file, of the lines `wanted` picks. A line that does
   * not read is logged and skipped, so one bad line cannot block the rest.
   * Reading a line takes most of a request's CPU time (the free plan allows
   * 10 ms), so a caller that needs only a few says which. `before` is how many
   * lines of the file come before `content`.
   */
  function readLines(path: string, content: string, wanted: (line: string) => boolean = () => true, before = 0): AttemptRecord[] {
    return content.split("\n").flatMap((line, i) => {
      if (line.trim() === "" || !wanted(line)) return [];
      let record = known.get(line);
      if (!record) {
        try {
          record = parseRecord(JSON.parse(line) as unknown, `${path}:${before + i + 1}`);
        } catch (error) {
          console.warn("data: skipped unreadable record", path, before + i + 1, String(error));
          return [];
        }
        known.set(line, record);
      }
      return [record];
    });
  }

  /**
   * Read, change, write with the SHA. If someone else wrote in between, wait,
   * read again and redo the change once; a second conflict is an error.
   * An unchanged file is not written, nor a new one that would be empty.
   */
  async function update(path: string, change: (current: string | null) => Promise<string>, message: string) {
    for (let tries = 1; ; tries++) {
      const file = await storage.read(path);
      const content = await change(file?.content ?? null);
      // Nothing to change (e.g. a retried write that is already stored): no commit.
      if (content === (file?.content ?? "")) return { sha: file?.sha ?? null, content };
      try {
        return { sha: await storage.write(path, content, file?.sha ?? null, message), content };
      } catch (error) {
        if (!(error instanceof WriteConflict) || tries >= 2) throw error;
        await sleep(RETRY_DELAY_MS);
      }
    }
  }

  /**
   * A state with everything still to be counted, for one that is lost or does
   * not read. Targets and settings are decisions made over time, not computed from
   * records: they are carried over from the stored document `previous`, if it has them.
   * The days in `except` are left out, for a caller that counts them itself.
   */
  async function startedOver(previous: string | null, except: readonly string[] = []): Promise<LearnerState> {
    const { days, diagnoses } = await recordNames();
    const stored = previous === null ? null : safeJson(previous);
    const carried = carriedFrom(stored, catalogue);
    // The settings are lost, and with them a possible opt-out: keep no recordings until asked to again.
    if (stored === null && diagnoses.length > 0) carried.settings = { ...carried.settings, keepRecordings: false };
    return startRecount({ ...emptyState(learnerId, catalogue), ...carried }, days.filter((day) => !except.includes(day)), diagnoses);
  }

  /** The days with Attempts and the ids of the diagnoses, from the names of their files. */
  async function recordNames() {
    const [days, diagnoses] = await Promise.all([storage.list(ATTEMPTS), storage.list(DIAGNOSES)]);
    return {
      days: days.flatMap((name) => /^(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(name)?.[1] ?? []),
      diagnoses: diagnoses.flatMap((name) => /^(.+)\.json$/.exec(name)?.[1] ?? []),
    };
  }

  /** The state after one step of its recount: one diagnosis, or as much of the next days as RECOUNT_STEP allows. */
  async function recountStep(state: LearnerState): Promise<LearnerState> {
    const id = state.recount?.diagnoses[0];
    if (id !== undefined) return refreshCounted(withDiagnosisCounted(state, id, await countedDiagnosis(state, id)), catalogue, now());
    let next = state;
    let room = RECOUNT_STEP.characters;
    for (let files = 0; files < RECOUNT_STEP.files && room > 0 && next.recount; files++) {
      const path = attemptsPath(next.recount.days[0]!);
      const content = (await storage.read(path))?.content ?? "";
      const before = next.recount.part?.lines ?? 0;
      const lines = content === "" ? [] : content.split("\n").slice(before);
      let taken = 0;
      while (taken < lines.length && room > 0) room -= lines[taken++]!.length + 1;
      const records = readLines(path, lines.slice(0, taken).join("\n"), undefined, before);
      next = withDayPart(next, records, taken, taken === lines.length, catalogue);
    }
    return refreshCounted(next, catalogue, now());
  }

  /** A diagnosis from its record, measured from its Attempts; as listed if the record is missing, null if it is not listed either. */
  async function countedDiagnosis(state: LearnerState, id: string): Promise<DiagnosisSummary | null> {
    const file = await storage.read(diagnosisPath(id));
    const record = file ? parseDiagnosis(safeJson(file.content)) : null;
    if (!record) console.warn("data: diagnosis record missing or unreadable", id);
    const listed = state.diagnoses.find((d) => d.id === id) ?? null;
    const summary = record ? withListedWhisper(state, diagnosisSummary(record, null)) : listed;
    if (!summary || summary.completedAt === null) return summary;
    return { ...summary, results: await resultsOf(summary) };
  }

  /** What a completed diagnosis measured. Its Attempts are all in one day file: it can only be continued on the day it started. */
  async function resultsOf({ id, createdAt }: Pick<DiagnosisSummary, "id" | "createdAt">) {
    const path = attemptsPath(dayOf(createdAt));
    const attempts = readLines(path, (await storage.read(path))?.content ?? "", (line) => line.includes(id));
    return diagnosisResults(attempts.filter((r) => r.diagnosisId === id), catalogue);
  }

  /** A Whisper check can land while the diagnosis is being completed: the summary with more of them wins. */
  function withListedWhisper(state: LearnerState, summary: DiagnosisSummary): DiagnosisSummary {
    const listed = state.diagnoses.find((d) => d.id === summary.id)?.whisper;
    return listed && listed.words > (summary.whisper?.words ?? 0) ? { ...summary, whisper: listed } : summary;
  }

  /**
   * The Fresh Passages used so far. Without an index (it came later than the first
   * passages) it is made from the passages themselves, INDEX_STEP at a time.
   */
  async function freshIndex(content: string | null): Promise<FreshIndex> {
    const stored = content === null ? null : parseFreshIndex(safeJson(content));
    const index = stored ?? { used: [], unread: await storage.list(FRESH) };
    if (index.unread.length === 0) return index;
    const files = await Promise.all(index.unread.slice(0, INDEX_STEP).map((name) => storage.read(`${FRESH}/${name}`)));
    const used = files.flatMap((f) => {
      const p = f && parseFreshPassage(safeJson(f.content));
      return p ? [fingerprintOf(p)] : [];
    });
    return { used: [...new Set([...index.used, ...used])], unread: index.unread.slice(INDEX_STEP) };
  }

  /** Nothing can rebuild the library, so one that does not read is an error, never replaced by an empty one. */
  function library(content: string | null): ScenarioLibrary {
    if (content === null) return emptyLibrary(learnerId);
    const parsed = parseLibrary(safeJson(content));
    if (!parsed) throw new Error(`${LIBRARY} cannot be read`);
    return parsed;
  }

  /** Focus Items are decisions made over time, so an unreadable file is an error here too. */
  function range(content: string | null): LearnerRange {
    if (content === null) return emptyRange(learnerId);
    const parsed = parseRange(safeJson(content));
    if (!parsed) throw new Error(`${RANGE} cannot be read`);
    return parsed;
  }

  /** Decisions made over time too: an unreadable file is an error. */
  function grammarTargets(content: string | null): LearnerGrammarTargets {
    if (content === null) return noGrammarTargets(learnerId);
    const parsed = parseGrammarTargets(safeJson(content));
    if (!parsed) throw new Error(`${GRAMMAR_TARGETS} cannot be read`);
    return parsed;
  }

  /** The Learner's own words are in it, so an unreadable file is an error here too. */
  function words(content: string | null): LearnerWords {
    if (content === null) return emptyWords(learnerId);
    const parsed = parseWords(safeJson(content));
    if (!parsed) throw new Error(`${WORDS} cannot be read`);
    return parsed;
  }

  /** Nothing can rebuild the reviews, so an unreadable file is an error here too. */
  function phrases(content: string | null): LearnerPhrases {
    if (content === null) return emptyPhrases(learnerId);
    const parsed = parsePhrases(safeJson(content));
    if (!parsed) throw new Error(`${PHRASES} cannot be read`);
    return parsed;
  }

  /** The pace of a story's tellings is only in it, so an unreadable file is an error here too. */
  function speaking(content: string | null): LearnerSpeaking {
    if (content === null) return emptySpeaking(learnerId);
    const parsed = parseSpeaking(safeJson(content));
    if (!parsed) throw new Error(`${SPEAKING} cannot be read`);
    return parsed;
  }

  /** The Learner chose these words, so an unreadable file is an error here too. */
  function vocabulary(content: string | null): LearnerVocabulary {
    if (content === null) return emptyVocabulary(learnerId);
    const parsed = parseVocabulary(safeJson(content));
    if (!parsed) throw new Error(`${VOCABULARY} cannot be read`);
    return parsed;
  }

  /** Reading time is only in it, so an unreadable file is an error here too. */
  function readingLog(content: string | null): LearnerReading {
    if (content === null) return emptyReading(learnerId);
    const parsed = parseReading(safeJson(content));
    if (!parsed) throw new Error(`${READING} cannot be read`);
    return parsed;
  }

  /** Exercises without a recording are only in it, so an unreadable file is an error here too. */
  async function practiceDays(content: string | null): Promise<LearnerPracticeDays> {
    if (content === null) {
      const state = await currentState((await storage.read(STATE))?.content ?? null);
      // Days not counted yet would be missing from the streak for good: the app asks again later.
      if (state.recount?.days.some((day) => !state.days[day])) throw new Error("the days are still being counted");
      return practiceDaysFromAttempts(state);
    }
    const parsed = parsePracticeDays(safeJson(content));
    if (!parsed) throw new Error(`${PRACTICE_DAYS} cannot be read`);
    return parsed;
  }

  /** Results entered by hand are only in it, so an unreadable file is an error here too. */
  function audits(content: string | null): LearnerAudits {
    if (content === null) return emptyAudits(learnerId);
    const parsed = parseAudits(safeJson(content));
    if (!parsed) throw new Error(`${AUDIT_INDEX} cannot be read`);
    return parsed;
  }

  async function storedAudit(id: string): Promise<{ record: AuditRecord; sha: string } | null> {
    const file = await storage.read(auditPath(id));
    if (!file) return null;
    const record = parseAudit(safeJson(file.content));
    if (!record) throw new Error(`${auditPath(id)} cannot be read`);
    return { record, sha: file.sha };
  }

  /** The records of a day file with one JSON object per line; one that does not read is logged and skipped. */
  function recordLines<T>(path: string, content: string, parse: (value: unknown) => T | null): T[] {
    return content.split("\n").flatMap((line, i) => {
      if (line.trim() === "") return [];
      const record = parse(safeJson(line));
      if (!record) console.warn("data: skipped unreadable record", path, i + 1);
      return record ?? [];
    });
  }

  const grammarLines = (path: string, content: string) => recordLines(path, content, parseGrammarRecord);
  const rangeLines = (path: string, content: string) => recordLines(path, content, parseRangeRecord);

  async function rebuiltGrammar(): Promise<LearnerGrammar> {
    return deriveGrammar(learnerId, (await storage.readFolder(GRAMMAR_DAYS)).flatMap((f) => grammarLines(f.path, f.content)));
  }

  /** A missing file is a new Learner's: looking for records costs a download of the whole repo. */
  async function grammar(content: string | null): Promise<LearnerGrammar> {
    return content === null ? emptyGrammar(learnerId) : (parseGrammar(safeJson(content)) ?? (await rebuiltGrammar()));
  }

  async function updateGrammar(change: (current: string | null) => Promise<LearnerGrammar>): Promise<LearnerGrammar> {
    let next: LearnerGrammar | null = null;
    await update(GRAMMAR, async (content) => `${JSON.stringify((next = await change(content)))}\n`, "Update grammar");
    return next!;
  }

  /** The stored state, or one to be counted from the records if it does not read. */
  async function currentState(content: string | null, except: readonly string[] = []): Promise<LearnerState> {
    const stored = content === null ? null : parseState(safeJson(content), catalogue);
    return stored ?? (await startedOver(content, except));
  }

  /** The state with every record of a day file counted; only lines it has not counted yet are read. */
  function withDayFile(state: LearnerState, day: string, content: string): LearnerState {
    const path = attemptsPath(day);
    const counted = new Set(state.days[day]?.ids);
    const fresh = readLines(path, content, (line) => !counted.has(lineId(line)));
    return withRecords(state, day, fresh, catalogue) ?? withDay(state, day, readLines(path, content), catalogue);
  }

  return {
    async appendAttempts(records) {
      const byDay = new Map<string, AttemptRecord[]>();
      for (const record of records) {
        const day = dayOf(record.createdAt);
        byDay.set(day, [...(byDay.get(day) ?? []), record]);
      }
      const written = new Map<string, string>();
      for (const [day, list] of byDay) {
        const { content } = await update(
          attemptsPath(day),
          async (current) => {
            // A record whose id is already stored is not added again, so a retried request cannot count twice.
            const stored = new Set((current ?? "").split("\n").map(lineId));
            const lines = list
              .filter((r) => !stored.has(r.id))
              .map((r) => {
                const line = JSON.stringify(r);
                known.set(line, r);
                return `${line}\n`;
              })
              .join("");
            return lines ? endLine(current) + lines : (current ?? "");
          },
          `Add ${list.length} attempt(s) on ${day}`,
        );
        written.set(day, content);
      }

      // The Attempts are stored now. A state that fails to update can be rebuilt from them.
      try {
        let state: LearnerState | null = null;
        await update(
          STATE,
          async (current) => {
            let next = await currentState(current, [...written.keys()]);
            // The day knows which records it has counted. So one whose state update failed
            // is counted now, and one that another device has counted meanwhile is not again.
            // A day still to be counted again is left to that.
            for (const [day, content] of written) {
              next = isToRecount(next, day) ? withAdded(next, records.length) : withDayFile(next, day, content);
            }
            next = refreshCounted(next, catalogue, now());
            state = next;
            return serialise(next);
          },
          `Update state after ${records.length} attempt(s)`,
        );
        return { state };
      } catch (error) {
        console.warn("data: state not updated", String(error));
        return { state: null };
      }
    },

    async readState() {
      const file = await storage.read(STATE);
      const stored = file ? parseState(safeJson(file.content), catalogue) : null;
      if (stored) return stored;
      const state = await startedOver(file?.content ?? null);
      // Stored so the next read need not list the records again; another write may win, which is fine.
      await storage.write(STATE, serialise(state), file?.sha ?? null, "Start the state again from the records").catch((error) =>
        console.warn("data: state not stored", String(error)),
      );
      return state;
    },

    async recount() {
      const file = await storage.read(STATE);
      const state = await currentState(file?.content ?? null);
      if (!state.recount && file) return state;
      try {
        const next = await recountStep(state);
        // Written only over the state it was counted from. If that has changed, the step is done again next time.
        await storage.write(STATE, serialise(next), file?.sha ?? null, "Count the state again from the records");
        return next;
      } catch (error) {
        console.warn("data: recount step not stored", String(error));
        return state;
      }
    },

    async rebuildState() {
      let state: LearnerState | null = null;
      await update(
        STATE,
        async (content) => {
          const [current, { days, diagnoses }] = await Promise.all([currentState(content), recordNames()]);
          state = await recountStep(startRecount(current, days, diagnoses));
          return serialise(state);
        },
        "Count the state again from the records",
      );
      return state!;
    },

    async updateState(change) {
      let state: LearnerState | null = null;
      await update(
        STATE,
        async (content) => {
          state = refreshCounted(change(await currentState(content)), catalogue, now());
          return serialise(state);
        },
        "Update state",
      );
      return state!;
    },

    async readDiagnosis(id) {
      const file = await storage.read(diagnosisPath(id));
      const record = file ? parseDiagnosis(safeJson(file.content)) : null;
      return file && record ? { record, sha: file.sha } : null;
    },

    async updateDiagnosis(id, change) {
      for (let tries = 1; ; tries++) {
        const found = await this.readDiagnosis(id);
        if (!found) return null;
        const next = change(found.record);
        if (next === found.record) return next;
        try {
          await this.writeDiagnosis(next, found.sha);
          return next;
        } catch (error) {
          if (!(error instanceof WriteConflict) || tries >= 2) throw error;
          await sleep(RETRY_DELAY_MS);
        }
      }
    },

    async listDiagnosis(record) {
      const summary = diagnosisSummary(record, record.completedAt === null ? null : await resultsOf(record));
      return this.updateState((s) => withDiagnosis(s, withListedWhisper(s, summary)));
    },

    async freshFingerprints() {
      return new Set((await freshIndex((await storage.read(FRESH_INDEX))?.content ?? null)).used);
    },

    async saveFreshPassage(passage) {
      // The index first: a passage listed there but never stored costs nothing, one missing there could come twice.
      await update(
        FRESH_INDEX,
        async (content) => {
          const { used, unread } = await freshIndex(content);
          const index: FreshIndex = { used: [...new Set([...used, fingerprintOf(passage)])], unread };
          return `${JSON.stringify(index)}\n`;
        },
        `List Fresh Passage ${passage.id}`,
      );
      await storage.write(freshPassagePath(passage.id), `${JSON.stringify(passage, null, 2)}\n`, null, `Add Fresh Passage ${passage.id}`);
    },

    async readFreshPassage(id) {
      // Read once more after a short wait: right after it is written, GitHub may not serve it yet.
      let file = await storage.read(freshPassagePath(id));
      if (!file) {
        await sleep(RETRY_DELAY_MS);
        file = await storage.read(freshPassagePath(id));
      }
      return file ? parseFreshPassage(safeJson(file.content)) : null;
    },

    async readLibrary() {
      return library((await storage.read(LIBRARY))?.content ?? null);
    },

    async updateLibrary(change) {
      let next: ScenarioLibrary | null = null;
      await update(
        LIBRARY,
        async (content) => {
          next = change(library(content));
          return `${JSON.stringify(next, null, 2)}\n`;
        },
        "Update scenarios",
      );
      return next!;
    },

    async updateRange(change) {
      let next: LearnerRange | null = null;
      await update(
        RANGE,
        async (content) => {
          next = change(range(content));
          return `${JSON.stringify(next, null, 2)}\n`;
        },
        "Update Focus Items",
      );
      return next!;
    },

    async readRange() {
      return range((await storage.read(RANGE))?.content ?? null);
    },

    async findRangeRecord(id, day) {
      const path = rangePath(day);
      return rangeLines(path, (await storage.read(path))?.content ?? "").find((r) => r.id === id) ?? null;
    },

    async saveRangeRecord(record) {
      const day = dayOf(record.createdAt);
      const path = rangePath(day);
      await update(
        path,
        async (current) => (rangeLines(path, current ?? "").some((r) => r.id === record.id) ? current! : `${endLine(current)}${JSON.stringify(record)}\n`),
        `Add a conversation's use of phrases on ${day}`,
      );
    },

    async rebuildRange() {
      const profile = deriveRangeProfile((await storage.readFolder(RANGE_DAYS)).flatMap((f) => rangeLines(f.path, f.content)));
      return this.updateRange((r) => ({ ...r, profile }));
    },

    async readGrammar() {
      const content = (await storage.read(GRAMMAR))?.content;
      if (content === undefined) return emptyGrammar(learnerId);
      // Stored, so the next read does not rebuild again.
      return parseGrammar(safeJson(content)) ?? this.rebuildGrammar();
    },

    async findGrammarRecord(id, day) {
      const path = grammarPath(day);
      return grammarLines(path, (await storage.read(path))?.content ?? "").find((r) => r.id === id) ?? null;
    },

    async saveGrammarRecord(record) {
      const day = dayOf(record.createdAt);
      const path = grammarPath(day);
      const { content } = await update(
        path,
        async (current) => (grammarLines(path, current ?? "").some((r) => r.id === record.id) ? current! : `${endLine(current)}${JSON.stringify(record)}\n`),
        `Add a grammar record on ${day}`,
      );
      return updateGrammar(async (current) => withGrammarDay(await grammar(current), day, grammarLines(path, content)));
    },

    rebuildGrammar: () => updateGrammar(rebuiltGrammar),

    async readGrammarTargets() {
      return grammarTargets((await storage.read(GRAMMAR_TARGETS))?.content ?? null);
    },

    async updateGrammarTargets(change) {
      let next: LearnerGrammarTargets | null = null;
      await update(
        GRAMMAR_TARGETS,
        async (content) => {
          const current = grammarTargets(content);
          next = change(current);
          return next === current ? (content ?? "") : `${JSON.stringify(next, null, 2)}\n`;
        },
        "Update Grammar Targets",
      );
      return next!;
    },

    async readWords() {
      return words((await storage.read(WORDS))?.content ?? null);
    },

    async updateWords(change) {
      let next: LearnerWords | null = null;
      await update(
        WORDS,
        async (content) => {
          const current = words(content);
          next = change(current);
          return next === current ? (content ?? "") : `${JSON.stringify(next)}\n`;
        },
        "Update Word List",
      );
      return next!;
    },

    async readPhrases() {
      return phrases((await storage.read(PHRASES))?.content ?? null);
    },

    async updatePhrases(change) {
      let next: LearnerPhrases | null = null;
      await update(
        PHRASES,
        async (content) => {
          const current = phrases(content);
          next = change(current);
          return next === current ? (content ?? "") : `${JSON.stringify(next)}\n`;
        },
        "Update Phrase Sets",
      );
      return next!;
    },

    async readSpeaking() {
      return speaking((await storage.read(SPEAKING))?.content ?? null);
    },

    async updateSpeaking(change) {
      let next: LearnerSpeaking | null = null;
      await update(
        SPEAKING,
        async (content) => {
          const current = speaking(content);
          next = change(current);
          return next === current ? (content ?? "") : `${JSON.stringify(next)}\n`;
        },
        "Update speaking exercises",
      );
      return next!;
    },

    async readVocabulary() {
      return vocabulary((await storage.read(VOCABULARY))?.content ?? null);
    },

    async updateVocabulary(change) {
      let next: LearnerVocabulary | null = null;
      await update(
        VOCABULARY,
        async (content) => {
          const current = vocabulary(content);
          next = change(current);
          return next === current ? (content ?? "") : `${JSON.stringify(next)}\n`;
        },
        "Update Vocabulary List",
      );
      return next!;
    },

    async readReading() {
      return readingLog((await storage.read(READING))?.content ?? null);
    },

    async updateReading(change) {
      let next: LearnerReading | null = null;
      await update(
        READING,
        async (content) => {
          const current = readingLog(content);
          next = change(current);
          return next === current ? (content ?? "") : `${JSON.stringify(next)}\n`;
        },
        "Update reading log",
      );
      return next!;
    },

    async readPracticeDays() {
      return practiceDays((await storage.read(PRACTICE_DAYS))?.content ?? null);
    },

    async updatePracticeDays(change) {
      let next: LearnerPracticeDays | null = null;
      await update(
        PRACTICE_DAYS,
        async (content) => {
          const current = await practiceDays(content);
          next = change(current);
          return next === current && content !== null ? content : `${JSON.stringify(next)}\n`;
        },
        "Update practice days",
      );
      return next!;
    },

    async readAudits() {
      return audits((await storage.read(AUDIT_INDEX))?.content ?? null);
    },

    async updateAudits(change) {
      let next: LearnerAudits | null = null;
      await update(
        AUDIT_INDEX,
        async (content) => {
          const current = audits(content);
          next = change(current);
          return next === current ? (content ?? "") : `${JSON.stringify(next, null, 2)}\n`;
        },
        "Update audits",
      );
      return next!;
    },

    async readAudit(id) {
      return (await storedAudit(id))?.record ?? null;
    },

    async createAudit(record) {
      await storage.write(auditPath(record.id), `${JSON.stringify(record, null, 2)}\n`, null, `Start audit ${record.id}`);
    },

    async updateAudit(id, change) {
      for (let tries = 1; ; tries++) {
        const again = tries < 2;
        const found = await storedAudit(id);
        if (!found && !again) return null;
        try {
          if (found) {
            const next = change(found.record);
            if (next !== found.record) await storage.write(auditPath(id), `${JSON.stringify(next, null, 2)}\n`, found.sha, `Update audit ${id}`);
            return next;
          }
        } catch (error) {
          if (!(error instanceof WriteConflict || error instanceof AuditConflict) || !again) throw error;
        }
        await sleep(RETRY_DELAY_MS);
      }
    },

    async freeSpeechCounts(diagnoses) {
      const counts: FreeSpeechCounts = {};
      for (const { id, createdAt } of diagnoses) {
        const path = attemptsPath(dayOf(createdAt));
        const attempts = readLines(path, (await storage.read(path))?.content ?? "", (line) => line.includes(id) && line.includes('"free-speech"'));
        counts[id] = diagnosisResults(attempts.filter((r) => r.diagnosisId === id && r.part === "free-speech"), catalogue).items;
      }
      return counts;
    },

    async saveFailure(failure) {
      const day = dayOf(failure.createdAt);
      await update(failuresPath(day), async (current) => `${endLine(current)}${JSON.stringify(failure)}\n`, `Add a failed recording on ${day}`);
    },
    async saveTip(tip) {
      const day = dayOf(tip.createdAt);
      await update(feedbackPath(day), async (current) => `${endLine(current)}${JSON.stringify(tip)}\n`, `Add a tip on ${day}`);
    },

    writeDiagnosis(record, sha) {
      const message = record.completedAt ? `Complete diagnosis ${record.id}` : `Update diagnosis ${record.id}`;
      return storage.write(diagnosisPath(record.id), `${JSON.stringify(record, null, 2)}\n`, sha, message);
    },
  };
}

/** `passages/fresh-index.json`: fingerprints of the Fresh Passages, and files not read into it yet. */
interface FreshIndex {
  used: string[];
  unread: string[];
}

/** Null if it does not read: then it is made again from the passages. */
function parseFreshIndex(value: unknown): FreshIndex | null {
  if (typeof value !== "object" || value === null) return null;
  const { used, unread } = value as Partial<FreshIndex>;
  const texts = (list: unknown): list is string[] => Array.isArray(list) && list.every((t) => typeof t === "string");
  return texts(used) && texts(unread) ? { used, unread } : null;
}

function fingerprintOf(passage: FreshPassage): string {
  return fingerprint(passage.chunks.map((c) => c.text).join(" "));
}

function serialise(state: LearnerState): string {
  // Not indented: that doubled the file, which every request reads.
  return `${JSON.stringify(state)}\n`;
}

/** The id of a stored record's line, without reading the rest of it: `toRecord` puts it first. */
function lineId(line: string): string {
  const id = /^\{"id":"([^"\\]*)"/.exec(line)?.[1];
  if (id !== undefined || line.trim() === "") return id ?? "";
  const record = safeJson(line) as { id?: unknown } | null;
  return typeof record?.id === "string" ? record.id : "";
}

/** The file so far, ending in a newline, so a new line never joins the last one. */
function endLine(text: string | null): string {
  if (!text) return "";
  return text.endsWith("\n") ? text : `${text}\n`;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
