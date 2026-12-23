// The NarratorCatalogue adapter: finds a book's recordings on LibriVox. Its API
// matches a title only exactly or from its start, and answers 404 when nothing
// fits, so the author's books are listed and the title is compared here.
// https://github.com/LibriVox/librivox-catalog/blob/master/application/libraries/Librivox_API.php
import type { NarratorRequest, NarratorSection, Recording } from "@pronunciation-trainer/core";

export type RecordingDetails = Pick<NarratorRequest, "recording" | "title" | "readers" | "sections">;

export interface NarratorCatalogue {
  /** Recordings of a book in English, by its title and author. */
  find(title: string, author: string): Promise<Recording[]>;
  /** One recording with its MP3s; null if there is none. */
  recording(id: number): Promise<RecordingDetails | null>;
}

const API = "https://librivox.org/api/feed/audiobooks";

export function createLibriVoxCatalogue(fetchFn: typeof fetch = fetch): NarratorCatalogue {
  async function books(query: Record<string, string>): Promise<Record<string, unknown>[]> {
    const url = new URL(API);
    for (const [key, value] of Object.entries({ ...query, format: "json" })) url.searchParams.set(key, value);
    const res = await fetchFn(url, { headers: { Accept: "application/json", "User-Agent": "pronunciation-trainer-worker" } });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`LibriVox: HTTP ${res.status}`);
    const body = (await res.json()) as { books?: unknown };
    // A PHP list with gaps comes as an object.
    return typeof body.books === "object" && body.books !== null ? (Object.values(body.books) as Record<string, unknown>[]) : [];
  }
  const list = (query: Record<string, string>) => books({ ...query, fields: "id,title,language,num_sections,totaltimesecs", limit: "500" });

  return {
    async find(title, author) {
      const wanted = plainTitle(title);
      if (wanted === "") return [];
      const name = lastName(author);
      const fits = (found: Record<string, unknown>[]) =>
        found.flatMap((b): Recording[] => {
          const recording = { id: count(b.id), title: String(b.title ?? ""), seconds: count(b.totaltimesecs), sections: count(b.num_sections) };
          return b.language === "English" && recording.id > 0 && recording.seconds > 0 && sameTitle(plainTitle(recording.title), wanted) ? [recording] : [];
        });
      const byAuthor = name ? fits(await list({ author: name })) : [];
      return byAuthor.length > 0 ? byAuthor : fits(await list({ title: `^${title.split(/[:;(]/)[0]!.trim()}` }));
    },

    async recording(id) {
      const [book] = await books({ id: String(id), extended: "1" });
      if (!book) return null;
      const readers = new Set<string>();
      const sections = (Array.isArray(book.sections) ? book.sections : []).flatMap((raw: Record<string, unknown>): NarratorSection[] => {
        const url = archiveUrl(raw.listen_url);
        if (!url) return [];
        for (const r of Array.isArray(raw.readers) ? (raw.readers as { display_name?: unknown }[]) : []) if (typeof r.display_name === "string") readers.add(r.display_name);
        return [{ number: count(raw.section_number), title: String(raw.title ?? "").slice(0, 200), url, seconds: count(raw.playtime) }];
      });
      sections.sort((a, b) => a.number - b.number);
      return sections.length === 0 ? null : { recording: id, title: String(book.title ?? ""), readers: [...readers].slice(0, 20), sections };
    },
  };
}

/** Numbers come as text. */
function count(value: unknown): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

/** Only MP3s on archive.org, over HTTPS: the app plays them and the data repo's job downloads them. */
function archiveUrl(value: unknown): string | null {
  try {
    const url = new URL(String(value));
    if (!/^(www\.)?archive\.org$/.test(url.hostname) || !url.pathname.endsWith(".mp3")) return null;
    url.protocol = "https:";
    return url.href;
  } catch {
    return null;
  }
}

/** Without a subtitle, an article, or LibriVox's "(version 2)". */
function plainTitle(title: string): string {
  return title
    .split(/[:;(]/)[0]!
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/^\s*(the|an?)\s+/, "")
    .replace(/\s+(the|an?)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

const sameTitle = (a: string, b: string) => a !== "" && (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `));

/** `Jane Austen` and `Austen, Jane` are both Austen. */
function lastName(author: string): string {
  const name = author.includes(",") ? author.split(",")[0]! : (author.split(/\s+(?:and|&)\s+/)[0]!.trim().split(/\s+/).at(-1) ?? "");
  return name === "Unknown" ? "" : name.trim();
}
