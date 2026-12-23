// Reading Room data in the private data repo:
//   books/index.json                          the library: one BookSummary per book
//   books/<id>/book.json                      the book's text
//   books/<id>/audio/<chapter>-<segment>.json one TTS segment: MP3 (base64) and word timings
//   books/<id>/narrator/request.json          which LibriVox recording to match, and which sections
//   books/<id>/narrator/status.json           what the matching has done (written by scripts/narrator)
//   books/<id>/narrator/chapter-<n>.json      word times of one chapter (written by scripts/narrator)
// Books and audio go through as they are, unread: parsing a novel takes more
// than the 10 ms of CPU a request gets on the free plan. The app, which writes
// them, checks them when it reads them.
import type { BookSummary, NarratorRequest, NarratorStatus } from "@pronunciation-trainer/core";
import { WriteConflict, type Storage } from "./storage";

const INDEX = "books/index.json";

type Bytes = ReadableStream | Uint8Array<ArrayBuffer>;

export interface ReadingStore {
  list(): Promise<BookSummary[]>;
  /** Stores a book's JSON, replacing one with the same id. */
  saveBook(id: string, json: Uint8Array): Promise<void>;
  /** Adds the book to the library, or replaces its entry. */
  addToLibrary(summary: BookSummary): Promise<void>;
  /** A stored book's JSON. */
  book(id: string): Promise<Bytes | null>;
  audio(id: string, chapter: number, segment: number): Promise<Bytes | null>;
  /** Stores a segment's audio once; a second write of the same segment keeps the first. */
  saveAudio(id: string, chapter: number, segment: number, json: Uint8Array): Promise<void>;
  narrator(id: string): Promise<{ request: NarratorRequest | null; status: NarratorStatus | null }>;
  /** Asks the data repo's job to match a recording: the commit starts it. */
  requestNarrator(id: string, request: NarratorRequest): Promise<void>;
  narratedChapter(id: string, chapter: number): Promise<Bytes | null>;
}

export function createReadingStore(storage: Storage): ReadingStore {
  const audioPath = (id: string, chapter: number, segment: number) => `books/${id}/audio/${chapter}-${segment}.json`;
  const requestPath = (id: string) => `books/${id}/narrator/request.json`;

  async function readJson<T>(path: string): Promise<T | null> {
    const file = await storage.read(path);
    return file ? (JSON.parse(file.content) as T) : null;
  }

  return {
    async list() {
      return (await readJson<BookSummary[]>(INDEX)) ?? [];
    },

    async saveBook(id, json) {
      const path = `books/${id}/book.json`;
      try {
        await storage.write(path, json, null, `Import book ${id}`);
      } catch (error) {
        if (!(error instanceof WriteConflict)) throw error;
        await storage.write(path, json, (await storage.read(path))?.sha ?? null, `Import book ${id} again`);
      }
    },

    async addToLibrary(summary) {
      // The library index: read, change, write with the SHA; one retry on a conflict.
      for (let tries = 1; ; tries++) {
        const file = await storage.read(INDEX);
        const list = file ? (JSON.parse(file.content) as BookSummary[]) : [];
        const next = [...list.filter((b) => b.id !== summary.id), summary];
        try {
          await storage.write(INDEX, `${JSON.stringify(next, null, 2)}\n`, file?.sha ?? null, `Add ${summary.id} to the library`);
          return;
        } catch (error) {
          if (!(error instanceof WriteConflict) || tries >= 2) throw error;
        }
      }
    },

    book: (id) => storage.open(`books/${id}/book.json`),

    audio: (id, chapter, segment) => storage.open(audioPath(id, chapter, segment)),

    async saveAudio(id, chapter, segment, json) {
      try {
        await storage.write(audioPath(id, chapter, segment), json, null, `Audio for ${id} ${chapter}-${segment}`);
      } catch (error) {
        // Another device generated it first: keep that one.
        if (!(error instanceof WriteConflict)) throw error;
      }
    },

    async narrator(id) {
      const [request, status] = await Promise.all([readJson<NarratorRequest>(requestPath(id)), readJson<NarratorStatus>(`books/${id}/narrator/status.json`)]);
      return { request, status };
    },

    async requestNarrator(id, request) {
      const path = requestPath(id);
      const existing = await storage.read(path);
      await storage.write(path, `${JSON.stringify(request, null, 2)}\n`, existing?.sha ?? null, `Match a narrator to ${id}`);
    },

    narratedChapter: (id, chapter) => storage.open(`books/${id}/narrator/chapter-${chapter}.json`),
  };
}
