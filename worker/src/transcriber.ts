// The Transcriber adapter: Whisper on Workers AI, an ear that is independent
// of the engine the Learner trains against.
// https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/
import { bytesToBase64 } from "./storage";

export interface Transcriber {
  /** The words heard in a WAV recording of English speech. Throws TranscriberError. */
  transcribe(wav: Uint8Array): Promise<string>;
}

/** Whisper gave no transcript: an outage, or the day's free Workers AI allowance is used up. */
export class TranscriberError extends Error {
  constructor(details: string) {
    super(details);
    this.name = "TranscriberError";
  }
}

const MODEL = "@cf/openai/whisper-large-v3-turbo";

export function createWorkersAiTranscriber(ai: Ai): Transcriber {
  return {
    async transcribe(wav) {
      let output;
      try {
        output = await ai.run(MODEL, {
          audio: bytesToBase64(wav),
          task: "transcribe",
          language: "en",
          // Drops silence, where Whisper tends to invent words. The passage is never
          // given as a prompt: that would help Whisper hear what should have been said.
          vad_filter: true,
          condition_on_previous_text: false,
        });
      } catch (error) {
        throw new TranscriberError(String(error));
      }
      if (typeof output?.text !== "string") throw new TranscriberError("the answer has no text");
      return output.text.trim();
    },
  };
}
