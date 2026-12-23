import {
  audioSegments,
  locate,
  narratedStart,
  narratedWordAt,
  segmentForParagraph,
  wordAt,
  type AudioSegment,
  type Chapter,
  type NarratedChapter,
  type SegmentAudio,
} from "@pronunciation-trainer/core";
import { audioUrl } from "./tts";

/** A word in a chapter. */
export interface Highlight {
  paragraph: number;
  offset: number;
  length: number;
}

/** A place to start from. */
export type Start = Pick<Highlight, "paragraph" | "offset">;

/** One audio file of a chapter, ready to play. */
interface Clip {
  url: string;
  /** Where to start for a place in the text, in ms. */
  from: (start: Start) => number;
  /** The word being said. */
  at: (ms: number) => Highlight | null;
  /** Where the chapter's text ends in it, in ms; null: at the end of the file. */
  end: number | null;
  release: () => void;
}

/** A chapter as audio files played one after another. */
export interface Track {
  clips: number;
  /** The file that reads this place. */
  indexOf: (start: Start) => number;
  /** `wanted` turns false once playback has stopped. */
  load: (index: number, wanted: () => boolean) => Promise<Clip>;
}

/** Read by the Azure voice, in segments that `audio` finds or generates. */
export function voiceTrack(chapter: Chapter, audio: (index: number, segment: AudioSegment, wanted: () => boolean) => Promise<SegmentAudio>): Track {
  const segments = audioSegments(chapter);
  return {
    clips: segments.length,
    indexOf: ({ paragraph, offset }) => segmentForParagraph(segments, paragraph, offset),
    async load(index, wanted) {
      const segment = segments[index]!;
      const { audio: mp3, words } = await audio(index, segment, wanted);
      const url = audioUrl(mp3);
      const placed = words.map((w) => ({ ...w, ...locate(segment, w.offset) }));
      return {
        url,
        from: ({ paragraph, offset }) => placed.find((w) => w.paragraph > paragraph || (w.paragraph === paragraph && w.offset + w.length > offset))?.start ?? 0,
        at(ms) {
          const word = wordAt(words, ms);
          return word && { ...locate(segment, word.offset), length: word.length };
        },
        end: null,
        release: () => URL.revokeObjectURL(url),
      };
    },
  };
}

/** Before the narrator's first word, and after the last: the recogniser cuts words short. */
const MARGIN_MS = 200;

/** Read by a LibriVox narrator, straight from archive.org. */
export function narratorTrack(chapter: NarratedChapter): Track {
  return {
    clips: chapter.parts.length,
    indexOf: ({ paragraph, offset }) => narratedStart(chapter, paragraph, offset)?.part ?? 0,
    async load(index) {
      const { url, words } = chapter.parts[index]!;
      return {
        url,
        from: ({ paragraph, offset }) => Math.max(0, (narratedStart({ ...chapter, parts: [chapter.parts[index]!] }, paragraph, offset)?.ms ?? words[0]?.[3] ?? 0) - MARGIN_MS),
        at(ms) {
          const word = narratedWordAt(words, ms);
          return word && { paragraph: word[0], offset: word[1], length: word[2] };
        },
        end: words.length > 0 ? words.at(-1)![4] + MARGIN_MS : null,
        release: () => {},
      };
    },
  };
}

/** Plays a stretch of an audio file; resolves true at its end and false when it is stopped. */
export function playStretch(player: HTMLAudioElement, input: { url: string; from: number; to: number | null; rate?: number; onTime?: (ms: number) => void; onStart?: () => void }): Promise<boolean> {
  const { url, from, to, rate = 1, onTime, onStart } = input;
  return new Promise((resolve, reject) => {
    const events = new AbortController();
    const { signal } = events;
    const finish = (settle: () => void) => {
      if (signal.aborted) return;
      events.abort();
      settle();
    };
    const time = () => {
      const ms = player.currentTime * 1000;
      if (to !== null && ms >= to) {
        finish(() => resolve(true));
        player.pause();
      } else onTime?.(ms);
    };
    player.addEventListener("timeupdate", time, { signal });
    player.addEventListener("ended", () => finish(() => resolve(true)), { signal });
    player.addEventListener("pause", () => player.ended || finish(() => resolve(false)), { signal });
    player.addEventListener("error", () => finish(() => reject(new Error("cannot play"))), { signal });
    const start = () => {
      if (from > 0) player.currentTime = from / 1000;
      player.playbackRate = rate;
      player.play().then(onStart, (error: unknown) => finish(() => reject(error instanceof Error ? error : new Error(String(error)))));
    };
    if (player.src === url && player.readyState >= 1) return start();
    player.src = url;
    // Only once the length is known does a phone jump to a time.
    player.addEventListener("loadedmetadata", start, { signal, once: true });
    player.load();
  });
}

/**
 * Plays a track to its end, each file loaded while the one before plays.
 * Resolves false when `stopped` turned true on the way.
 */
export async function playTrack(input: {
  player: HTMLAudioElement;
  track: Track;
  start: Start;
  stopped: () => boolean;
  onLoading: (loading: boolean) => void;
  onWord: (word: Highlight) => void;
}): Promise<boolean> {
  const { player, track, start, stopped, onLoading, onWord } = input;
  const first = track.indexOf(start);
  const load = (index: number) => {
    const clip = track.load(index, () => !stopped());
    // Handled when its turn comes.
    clip.catch(() => {});
    return clip;
  };
  let next = load(first);
  for (let i = first; i < track.clips; i++) {
    onLoading(true);
    const clip = await next;
    try {
      if (stopped()) return false;
      if (i + 1 < track.clips) next = load(i + 1);
      onLoading(false);
      const played = await playStretch(player, {
        url: clip.url,
        from: i === first ? clip.from(start) : clip.from({ paragraph: 0, offset: 0 }),
        to: clip.end,
        onTime(ms) {
          const word = stopped() ? null : clip.at(ms);
          if (word) onWord(word);
        },
      });
      if (!played || stopped()) return false;
    } finally {
      clip.release();
    }
  }
  return true;
}
