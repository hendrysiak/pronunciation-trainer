// Layout of the private data repo:
//   attempts/YYYY-MM-DD.jsonl  append-only, one AttemptRecord per line, grouped by UTC day
//   diagnoses/<id>.json        one Pronunciation Diagnosis, updated until it is completed
//   passages/fresh/<id>.json   one Fresh Passage, written once
//   feedback/YYYY-MM-DD.jsonl  append-only, one TipRecord per line: Claude's tips with their prompt version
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
//   vocabulary.json           the LearnerVocabulary: words from books with their sentences and reviews
//   reading.json              the LearnerReading: the place in each book, reading time and Comprehension Checks
//   practice-days.json        the LearnerPracticeDays: the days that count for the streak
//   state.json                the derived LearnerState, rewritten on every write; it keeps less of older days
import {
  carriedFrom,
  dayOf,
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
  parseLibrary,
  parsePhrases,
  parseSpeaking,
  parseWords,
  parsePracticeDays,
  practiceDaysFromAttempts,
  parseRange,
  deriveGrammar,
  deriveRangeProfile,
  deriveState,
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
  refreshTargets,
  withDay,
  withDiagnosis,
  withGrammarDay,
  withRecords,
  type AttemptRecord,
  type Catalogue,
  type DiagnosisRecord,
  type FreshPassage,
  type GrammarRecord,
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
} from "@pronunciation-trainer/core";
import { WriteConflict, type Storage } from "./storage";

const ATTEMPTS = "attempts";
const DIAGNOSES = "diagnoses";
const FRESH = "passages/fresh";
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
export const VOCABULARY = "vocabulary.json";
export const READING = "reading.json";
export const PRACTICE_DAYS = "practice-days.json";
/** GitHub can serve the old SHA for a moment after a write: wait before the one retry. */
const RETRY_DELAY_MS = 750;

export interface DataStore {
  /** Appends the records to their day files, then updates the state; state is null if only that failed. */
  appendAttempts(records: readonly AttemptRecord[]): Promise<{ state: LearnerState | null }>;
  /** The stored state; rebuilt from the records (and stored) if there is none yet. */
  readState(): Promise<LearnerState>;
  /** Rebuilds the state from every stored record and stores it. */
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
  /** Fingerprints of every stored Fresh Passage, so none is served twice. */
  freshFingerprints(): Promise<Set<string>>;
  /** Stores a new Fresh Passage; it is never rewritten. */
  saveFreshPassage(passage: FreshPassage): Promise<void>;
  readFreshPassage(id: string): Promise<FreshPassage | null>;
  /** Appends a tip to its day file. */
  saveTip(tip: TipRecord): Promise<void>;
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
   * 10 ms), so a caller that needs only a few says which.
   */
  function readLines(path: string, content: string, wanted: (line: string) => boolean = () => true): AttemptRecord[] {
    return content.split("\n").flatMap((line, i) => {
      if (line.trim() === "" || !wanted(line)) return [];
      let record = known.get(line);
      if (!record) {
        try {
          record = parseRecord(JSON.parse(line) as unknown, `${path}:${i + 1}`);
        } catch (error) {
          console.warn("data: skipped unreadable record", path, i + 1, String(error));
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
   * The state rebuilt from the Attempts and the diagnosis records. Targets and
   * settings are decisions made over time, not computed from records: they are
   * carried over from the stored state document `previous`, if it has them.
   */
  async function rebuilt(previous: string | null): Promise<LearnerState> {
    const [files, diagnosisFiles] = await Promise.all([storage.readFolder(ATTEMPTS), storage.readFolder(DIAGNOSES)]);
    const records = files.filter((f) => f.path.endsWith(".jsonl")).flatMap((f) => readLines(f.path, f.content));
    const diagnoses = diagnosisFiles.flatMap((f) => {
      const record = f.path.endsWith(".json") ? parseDiagnosis(safeJson(f.content)) : null;
      if (!record) console.warn("data: skipped unreadable diagnosis", f.path);
      return record ? [diagnosisSummary(record, resultsOf(record, records))] : [];
    });
    const stored = previous === null ? null : safeJson(previous);
    const carried = carriedFrom(stored, catalogue);
    // The settings are lost, and with them a possible opt-out: keep no recordings until asked to again.
    if (stored === null && diagnoses.length > 0) carried.settings = { ...carried.settings, keepRecordings: false };
    return refreshTargets(deriveState(learnerId, records, catalogue, { ...carried, diagnoses }), catalogue, now());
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
    if (content === null) return practiceDaysFromAttempts(await currentState((await storage.read(STATE))?.content ?? null));
    const parsed = parsePracticeDays(safeJson(content));
    if (!parsed) throw new Error(`${PRACTICE_DAYS} cannot be read`);
    return parsed;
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

  /** What a completed diagnosis measured; null for an unfinished one. */
  function resultsOf(diagnosis: DiagnosisRecord, records: readonly AttemptRecord[]) {
    if (diagnosis.completedAt === null) return null;
    return diagnosisResults(records.filter((r) => r.diagnosisId === diagnosis.id), catalogue);
  }

  /** The stored state, or one rebuilt from the records if it does not read. */
  async function currentState(content: string | null): Promise<LearnerState> {
    const stored = content === null ? null : parseState(safeJson(content), catalogue);
    return stored ?? (await rebuilt(content));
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
            // No usable state (also one counted with another catalogue version):
            // rebuild from the archive, which may lag behind the write just made,
            // so the days written here are counted on top.
            let next = await currentState(current);
            // The day knows which records it has counted. So one whose state update failed
            // is counted now, and one that another device has counted meanwhile is not again.
            for (const [day, content] of written) next = withDayFile(next, day, content);
            next = refreshTargets(next, catalogue, now());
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
      const state = await rebuilt(file?.content ?? null);
      // Stored so the next read does not rebuild again; another write may win, which is fine.
      await storage.write(STATE, serialise(state), file?.sha ?? null, "Rebuild state from attempts").catch((error) =>
        console.warn("data: rebuilt state not stored", String(error)),
      );
      return state;
    },

    async rebuildState() {
      let state: LearnerState | null = null;
      await update(
        STATE,
        async (previous) => {
          state = await rebuilt(previous);
          return serialise(state);
        },
        "Rebuild state from attempts",
      );
      return state!;
    },

    async updateState(change) {
      let state: LearnerState | null = null;
      await update(
        STATE,
        async (content) => {
          state = refreshTargets(change(await currentState(content)), catalogue, now());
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
      // All of a diagnosis's Attempts are in one day file: it can only be continued on the day it started.
      const path = attemptsPath(dayOf(record.createdAt));
      const attempts = record.completedAt === null ? [] : readLines(path, (await storage.read(path))?.content ?? "", (line) => line.includes(record.id));
      const summary = diagnosisSummary(record, resultsOf(record, attempts));
      return this.updateState((s) => {
        // A Whisper check can land while the diagnosis is being completed: the summary with more of them wins.
        const listed = s.diagnoses.find((d) => d.id === record.id)?.whisper;
        const whisper = listed && listed.words > (summary.whisper?.words ?? 0) ? listed : summary.whisper;
        return withDiagnosis(s, { ...summary, whisper });
      });
    },

    async freshFingerprints() {
      const files = await storage.readFolder(FRESH);
      return new Set(
        files.flatMap((f) => {
          const p = parseFreshPassage(safeJson(f.content));
          return p ? [fingerprint(p.chunks.map((c) => c.text).join(" "))] : [];
        }),
      );
    },

    async saveFreshPassage(passage) {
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
