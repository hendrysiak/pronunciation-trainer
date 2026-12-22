// A copy of what the microphone hears while Azure scores it, for the Fresh
// Passage's independent check. Sent as 16 kHz mono WAV, which every engine
// reads; what MediaRecorder produces differs between browsers.
const SAMPLE_RATE = 16_000;

/** Records a stream until `stop`, which gives the WAV; null if this browser could not record it. */
export function recordStream(stream: MediaStream): { stop: () => Promise<Blob | null> } {
  let recorder: MediaRecorder;
  const parts: Blob[] = [];
  try {
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.start();
  } catch {
    return { stop: async () => null };
  }
  return {
    async stop() {
      try {
        if (recorder.state !== "inactive") {
          await new Promise<void>((resolve, reject) => {
            recorder.onstop = () => resolve();
            recorder.onerror = () => reject(new Error("recording failed"));
            recorder.stop();
          });
        }
        return await toWav(new Blob(parts, { type: recorder.mimeType }));
      } catch {
        // The score matters more than the copy.
        return null;
      }
    },
  };
}

async function toWav(recorded: Blob): Promise<Blob> {
  // Decoding resamples to the context's rate; the context is never played.
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const audio = await context.decodeAudioData(await recorded.arrayBuffer());
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  const mono = new Float32Array(audio.length);
  for (const channel of channels) channel.forEach((v, i) => (mono[i]! += v / channels.length));
  return new Blob([encodeWav(mono, SAMPLE_RATE)], { type: "audio/wav" });
}

/** Mono samples (-1 to 1) as a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const bytes = samples.length * 2;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const tag = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  tag(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, bytes, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 0x7fff), true));
  return view.buffer as ArrayBuffer;
}
