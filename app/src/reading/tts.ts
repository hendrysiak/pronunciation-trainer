import type { SegmentAudio, WordTiming } from "@pronunciation-trainer/core";
import type { TokenSource } from "../scoring/azure-token";

/** A General American neural voice. */
export const VOICE = "en-US-JennyNeural";

/**
 * Reads a text aloud with Azure TTS in the browser and returns the MP3 and
 * the time of every word. The token comes from the Worker; the key never
 * reaches the device. Each call counts its characters against the F0 allowance.
 */
export async function synthesize(text: string, tokens: TokenSource): Promise<SegmentAudio> {
  const [sdk, token] = await Promise.all([import("microsoft-cognitiveservices-speech-sdk"), tokens.get()]);
  const config = sdk.SpeechConfig.fromAuthorizationToken(token.token, token.region);
  config.speechSynthesisVoiceName = VOICE;
  // 32 kbit/s mono: about 240 kB a minute, so a 1.5-minute segment stays well under the Worker's limit.
  config.speechSynthesisOutputFormat = sdk.SpeechSynthesisOutputFormat.Audio16Khz32KBitRateMonoMp3;
  // No audio output: the MP3 comes back as data, to be stored and played by the reader.
  const synthesizer = new sdk.SpeechSynthesizer(config, null);
  const words: WordTiming[] = [];
  synthesizer.wordBoundary = (_sender, e) => {
    if (e.boundaryType !== sdk.SpeechSynthesisBoundaryType.Word) return;
    // Offsets and durations are in ticks of 100 ns.
    const start = Math.round(e.audioOffset / 10_000);
    words.push({ offset: e.textOffset, length: e.wordLength, start, end: start + Math.round(e.duration / 10_000) });
  };
  try {
    const audio = await new Promise<ArrayBuffer>((resolve, reject) =>
      synthesizer.speakTextAsync(
        text,
        (result) => {
          if (result.reason === sdk.ResultReason.SynthesizingAudioCompleted) resolve(result.audioData);
          else reject(new Error(result.errorDetails || "Azure did not read the text"));
        },
        (error) => reject(new Error(error)),
      ),
    );
    return { audio: toBase64(new Uint8Array(audio)), words: words.sort((a, b) => a.start - b.start) };
  } finally {
    synthesizer.close();
  }
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** An object URL for stored MP3 audio; revoke it when done. */
export function audioUrl(base64: string): string {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
}
