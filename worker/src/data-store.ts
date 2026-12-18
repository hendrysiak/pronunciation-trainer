// Layout of the private data repo:
//   attempts/YYYY-MM-DD.jsonl  append-only, one AttemptRecord per line, grouped by UTC day
//   state.json                 the derived LearnerState, rewritten on every write
import {
  dayOf,
  deriveState,
  parseRecord,
  parseState,
  withDay,
  type AttemptRecord,
  type Catalogue,
  type LearnerState,
} from "@pronunciation-trainer/core";
import { WriteConflict, type Storage } from "./storage";

const ATTEMPTS = "attempts";
const STATE = "state.json";
/** GitHub can serve the old SHA for a moment after a write: wait before the one retry. */
const RETRY_DELAY_MS = 750;

export interface DataStore {
  /** Appends the records to their day files, then updates the state; state is null if only that failed. */
  appendAttempts(records: readonly AttemptRecord[]): Promise<{ state: LearnerState | null }>;
  /** The stored state; rebuilt from the records (and stored) if there is none yet. */
  readState(): Promise<LearnerState>;
  /** Rebuilds the state from every stored record and stores it. */
  rebuildState(): Promise<LearnerState>;
}

export interface DataStoreOptions {
  /** The Error Catalogue the state's item counts are detected with. */
  catalogue: Catalogue;
  sleep?: (ms: number) => Promise<void>;
}

export function attemptsPath(day: string): string {
  return `${ATTEMPTS}/${day}.jsonl`;
}

export function createDataStore(storage: Storage, learnerId: string, options: DataStoreOptions): DataStore {
  const { catalogue } = options;
  const sleep = options.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  /**
   * Read, change, write with the SHA. If someone else wrote in between, wait,
   * read again and redo the change once; a second conflict is an error.
   */
  async function update(path: string, change: (current: string | null) => Promise<string>, message: string) {
    for (let tries = 1; ; tries++) {
      const file = await storage.read(path);
      const content = await change(file?.content ?? null);
      try {
        return { sha: await storage.write(path, content, file?.sha ?? null, message), content };
      } catch (error) {
        if (!(error instanceof WriteConflict) || tries >= 2) throw error;
        await sleep(RETRY_DELAY_MS);
      }
    }
  }

  async function rebuilt(): Promise<LearnerState> {
    const files = await storage.readFolder(ATTEMPTS);
    const records = files.filter((f) => f.path.endsWith(".jsonl")).flatMap((f) => readLines(f.path, f.content));
    return deriveState(learnerId, records, catalogue);
  }

  /**
   * The day's records: what this request wrote, or a fresh read if that already
   * holds more (another device appended since). Day files only grow, so the
   * longer one that starts with our write is the newer one. GitHub can serve
   * the old file for a moment after a write, so a fresh read alone could miss
   * the records just written.
   */
  async function dayRecords(day: string, written: string): Promise<AttemptRecord[]> {
    const path = attemptsPath(day);
    const fresh = (await storage.read(path))?.content;
    const latest = fresh !== undefined && fresh.length > written.length && fresh.startsWith(written) ? fresh : written;
    return readLines(path, latest);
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
        const lines = list.map((r) => `${JSON.stringify(r)}\n`).join("");
        const { content } = await update(
          attemptsPath(day),
          async (current) => endLine(current) + lines,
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
            // A state counted with another catalogue version does not parse either.
            const stored = current === null ? null : parseState(safeJson(current), catalogue);
            // No usable state: rebuild from the archive, which may lag behind the
            // write just made, so the days written here are summarised on top.
            let next = stored ?? (await rebuilt());
            // Each day is summarised again from its whole file, so a record another
            // device wrote meanwhile is counted, and none twice.
            for (const [day, content] of written) next = withDay(next, day, await dayRecords(day, content), catalogue);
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
      const state = await rebuilt();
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
        async () => {
          state = await rebuilt();
          return serialise(state);
        },
        "Rebuild state from attempts",
      );
      return state!;
    },
  };
}

/** The records of one day file. A line that does not read is logged and skipped, so one bad line cannot block the rest. */
function readLines(path: string, content: string): AttemptRecord[] {
  return content.split("\n").flatMap((line, i) => {
    if (line.trim() === "") return [];
    try {
      return [parseRecord(JSON.parse(line) as unknown, `${path}:${i + 1}`)];
    } catch (error) {
      console.warn("data: skipped unreadable record", path, i + 1, String(error));
      return [];
    }
  });
}

function serialise(state: LearnerState): string {
  return `${JSON.stringify(state, null, 2)}\n`;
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
