// Reading Room data in the private data repo:
//   books/index.json                          the library: one BookSummary per book
//   books/<id>/book.json                      the book's text
//   books/<id>/audio/<chapter>-<segment>.json one TTS segment: MP3 (base64) and word timings
import { summarizeBook, type Book, type BookSummary, type SegmentAudio } from "@pronunciation-trainer/core";
import { WriteConflict, type Storage } from "./storage";

const INDEX = "books/index.json";

export interface ReadingStore {
  list(): Promise<BookSummary[]>;
  /** Stores the book (replacing one with the same id) and adds it to the library. */
  save(book: Book): Promise<BookSummary>;
  get(id: string): Promise<Book | null>;
  audio(id: string, chapter: number, segment: number): Promise<SegmentAudio | null>;
  /** Stores a segment's audio once; a second write of the same segment keeps the first. */
  saveAudio(id: string, chapter: number, segment: number, audio: SegmentAudio): Promise<void>;
}

export function createReadingStore(storage: Storage): ReadingStore {
  const audioPath = (id: string, chapter: number, segment: number) => `books/${id}/audio/${chapter}-${segment}.json`;

  async function readJson<T>(path: string): Promise<T | null> {
    const file = await storage.read(path);
    return file ? (JSON.parse(file.content) as T) : null;
  }

  return {
    async list() {
      return (await readJson<BookSummary[]>(INDEX)) ?? [];
    },

    async save(book) {
      const path = `books/${book.id}/book.json`;
      const existing = await storage.read(path);
      await storage.write(path, `${JSON.stringify(book)}\n`, existing?.sha ?? null, `Import book ${book.id}`);
      const summary = summarizeBook(book);
      // The library index: read, change, write with the SHA; one retry on a conflict.
      for (let tries = 1; ; tries++) {
        const file = await storage.read(INDEX);
        const list = file ? (JSON.parse(file.content) as BookSummary[]) : [];
        const next = [...list.filter((b) => b.id !== book.id), summary];
        try {
          await storage.write(INDEX, `${JSON.stringify(next, null, 2)}\n`, file?.sha ?? null, `Add ${book.id} to the library`);
          return summary;
        } catch (error) {
          if (!(error instanceof WriteConflict) || tries >= 2) throw error;
        }
      }
    },

    async get(id) {
      return readJson<Book>(`books/${id}/book.json`);
    },

    async audio(id, chapter, segment) {
      return readJson<SegmentAudio>(audioPath(id, chapter, segment));
    },

    async saveAudio(id, chapter, segment, audio) {
      try {
        await storage.write(audioPath(id, chapter, segment), JSON.stringify(audio), null, `Audio for ${id} ${chapter}-${segment}`);
      } catch (error) {
        // Another device generated it first: keep that one.
        if (!(error instanceof WriteConflict)) throw error;
      }
    },
  };
}
