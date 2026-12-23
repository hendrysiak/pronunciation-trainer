import type { Book, NarratedChapter, NarratorRequest, NarratorStatus } from "@pronunciation-trainer/core";
import { describe, expect, it } from "vitest";
import { narrationStatus } from "../src/reading/Narrator";
import { narratorTrack, voiceTrack } from "../src/reading/player";

const book: Book = {
  id: "gutenberg-1",
  title: "A Book",
  author: "Somebody",
  source: "gutenberg",
  difficulty: "easier",
  chapters: Array.from({ length: 4 }, (_, i) => ({ title: String(i), paragraphs: ["Some words here."] })),
};
const request: NarratorRequest = {
  recording: 7,
  title: "A Book",
  readers: [],
  sections: [1, 2, 3, 4].map((number) => ({ number, title: "", url: `https://archive.org/${number}.mp3`, seconds: 600 })),
  wanted: [1, 2, 3, 4],
  requestedAt: "2026-12-23T09:00:00.000Z",
};
const status = (over: Partial<NarratorStatus> = {}): NarratorStatus => ({ recording: 7, sections: { 1: { chapters: [0] } }, ...over });

describe("narrationStatus", () => {
  it("tells a ready chapter from one still being matched", () => {
    expect(narrationStatus(book, 0, { request: null, status: null })).toBe("none");
    expect(narrationStatus(book, 0, { request, status: null })).toBe("matching");
    expect(narrationStatus(book, 0, { request, status: status() })).toBe("ready");
    expect(narrationStatus(book, 1, { request, status: status() })).toBe("matching");
  });

  it("tells a chapter that failed from one never asked for", () => {
    const finished = request.requestedAt;
    const some = { ...request, wanted: [1] };
    expect(narrationStatus(book, 3, { request: some, status: status({ finished }) })).toBe("none");
    const all = Object.fromEntries([1, 2, 3, 4].map((n) => [n, { chapters: [], error: "not found in the book" }]));
    expect(narrationStatus(book, 3, { request, status: status({ finished, sections: all }) })).toBe("failed");
    // Asked for again: the job has not been through the new request.
    expect(narrationStatus(book, 3, { request: { ...request, requestedAt: "later" }, status: status({ finished, sections: all }) })).toBe("matching");
  });
});

describe("tracks", () => {
  it("starts the narrator at a word, and stops after the last one", async () => {
    const chapter: NarratedChapter = {
      recording: 7,
      parts: [
        { section: 1, url: "https://archive.org/1.mp3", words: [[0, 0, 4, 30_000, 30_300], [0, 5, 5, 30_400, 30_800]] },
        { section: 2, url: "https://archive.org/2.mp3", words: [[1, 0, 4, 20_000, 20_300]] },
      ],
    };
    const track = narratorTrack(chapter);
    expect(track.indexOf({ paragraph: 1, offset: 0 })).toBe(1);
    const clip = await track.load(0, () => true);
    // The introduction is skipped.
    expect(clip.from({ paragraph: 0, offset: 0 })).toBe(29_800);
    expect(clip.from({ paragraph: 0, offset: 6 })).toBe(30_200);
    expect(clip.at(30_500)).toEqual({ paragraph: 0, offset: 5, length: 5 });
    expect(clip.end).toBe(31_000);
  });

  it("goes on with the Azure voice at the word where it stopped", async () => {
    const words = [
      { offset: 0, length: 3, start: 0, end: 200 },
      { offset: 4, length: 3, start: 300, end: 500 },
      { offset: 10, length: 5, start: 900, end: 1200 },
    ];
    const track = voiceTrack({ title: "I", paragraphs: ["One two.", "Three."] }, async () => ({ audio: "AAAA", words }));
    const clip = await track.load(0, () => true);
    expect(clip.from({ paragraph: 0, offset: 4 })).toBe(300);
    expect(clip.from({ paragraph: 1, offset: 0 })).toBe(900);
    expect(clip.at(1000)).toEqual({ paragraph: 1, offset: 0, length: 5 });
    clip.release();
  });
});
