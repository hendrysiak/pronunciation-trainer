import type { TokenSource } from "../scoring/azure-token";
import { audioUrl, synthesize } from "../reading/tts";

/** How fast the slow model plays: slower, but each sound stays clear. */
export const SLOW_RATE = 0.7;
/** The browser voice at slow speed; its rate scale differs from audio playback. */
export const BROWSER_SLOW_RATE = 0.6;

export interface ModelVoice {
  /**
   * Plays a General American model of the text; resolves when playback starts.
   * `onEnd` is called when it has played to the end, not when something else interrupts it.
   */
  play(text: string, slow: boolean, onEnd?: () => void): Promise<void>;
  /** Silences the voice, also one still being synthesised. */
  stop(): void;
}

export interface ModelVoiceDeps {
  /** Azure neural TTS: an MP3 (base64) of the text. */
  synthesize(text: string): Promise<string>;
  /** Plays MP3 audio at a rate, keeping the pitch. */
  playAudio(base64: string, rate: number, onEnd?: () => void): Promise<void>;
  /** The browser's own voice (Web Speech API); throws when there is none. */
  speak(text: string, rate: number, onEnd?: () => void): Promise<void>;
  /** Stops whatever is playing. */
  stop(): void;
}

/**
 * The model voice of Targeted Practice: Azure neural TTS through the same
 * token as scoring, each text synthesised once and replayed from memory (slow
 * is the same audio played slower). If Azure is not available, the browser's
 * own en-US voice reads it instead, and goes on doing so for the session. If
 * only the playback fails, the browser voice reads that one text.
 */
export function createModelVoice(deps: ModelVoiceDeps): ModelVoice {
  const cache = new Map<string, Promise<string>>();
  let azure = true;
  let stops = 0;
  return {
    stop() {
      stops++;
      deps.stop();
    },
    async play(text, slow, onEnd) {
      const before = stops;
      const end = onEnd ? ([onEnd] as const) : [];
      if (azure) {
        let audio = cache.get(text);
        if (!audio) {
          audio = deps.synthesize(text);
          cache.set(text, audio);
        }
        let mp3: string | null = null;
        try {
          mp3 = await audio;
        } catch (error) {
          // Azure cannot read aloud now (no token, F0 limit, offline): the browser voice from here on.
          cache.delete(text);
          azure = false;
          console.warn("model voice: Azure TTS failed, using the browser voice", String(error));
        }
        if (stops !== before) return;
        if (mp3 !== null) {
          try {
            return await deps.playAudio(mp3, slow ? SLOW_RATE : 1, ...end);
          } catch (error) {
            // Another Listen pressed meanwhile stopped this one: nothing to do.
            if (error instanceof DOMException && error.name === "AbortError") return;
            console.warn("model voice: audio not played, using the browser voice once", String(error));
          }
        }
      }
      await deps.speak(text, slow ? BROWSER_SLOW_RATE : 1, ...end);
    },
  };
}

/** The model voice with Azure TTS (when there is a token source) and the browser voice as fallback. */
export function browserModelVoice(tokens: TokenSource | null): ModelVoice {
  let current: HTMLAudioElement | null = null;
  return createModelVoice({
    synthesize: async (text) => {
      if (!tokens) throw new Error("no Azure token source");
      return (await synthesize(text, tokens)).audio;
    },
    playAudio: async (base64, rate, onEnd) => {
      current?.pause();
      const url = audioUrl(base64);
      const audio = new Audio(url);
      audio.preservesPitch = true;
      audio.playbackRate = rate;
      audio.addEventListener("ended", () => URL.revokeObjectURL(url), { once: true });
      if (onEnd) audio.addEventListener("ended", onEnd, { once: true });
      current = audio;
      await audio.play();
    },
    stop: () => {
      current?.pause();
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    },
    speak: async (text, rate, onEnd) => {
      if (typeof speechSynthesis === "undefined") throw new Error("no browser voice");
      speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      const voice = speechSynthesis.getVoices().find((v) => v.lang === "en-US");
      if (voice) utterance.voice = voice;
      utterance.rate = rate;
      if (onEnd) utterance.addEventListener("end", onEnd, { once: true });
      speechSynthesis.speak(utterance);
    },
  });
}

/** Longer than any line takes; some browsers never say that their own voice has finished. */
const LONGEST_LINE_MS = 10_000;

/** Plays the text to its end. A voice that cannot play is skipped; `signal` throws an AbortError. */
export async function playThrough(voice: ModelVoice, text: string, signal: AbortSignal, longestMs = LONGEST_LINE_MS): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    signal.addEventListener("abort", () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      voice.stop();
      reject(new DOMException("Recording cancelled", "AbortError"));
    }, { once: true });
    const end = () => {
      over = true;
      clearTimeout(timer);
      resolve();
    };
    // Counted from the start of playback, so slow synthesis cannot open the microphone over the voice.
    voice.play(text, false, end).then(() => {
      if (!over) timer = setTimeout(end, longestMs);
    }, end);
  });
}
