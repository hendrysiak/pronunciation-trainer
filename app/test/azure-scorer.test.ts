import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import hello from "../../core/test/fixtures/azure-hello.json";
import { createAzureScorer } from "../src/scoring/azure-scorer";
import { ScoreError } from "../src/scoring/scorer";

const azure = vi.hoisted(() => ({
  /** Gives the recognition its result, as Azure does after a silence or the end of the audio. */
  answer: (_result: unknown) => {},
  audioClosed: vi.fn(),
  recognizerClosed: vi.fn(),
  setProperty: vi.fn(),
}));

vi.mock("../src/scoring/microphone", () => ({
  openMicrophone: async () => ({ ok: true, stream: {} }),
  stopStream: () => {},
}));
vi.mock("microsoft-cognitiveservices-speech-sdk", () => ({
  SpeechConfig: { fromAuthorizationToken: () => ({ setProperty: azure.setProperty }) },
  AudioConfig: { fromStreamInput: () => ({ close: azure.audioClosed }) },
  PronunciationAssessmentConfig: class {
    applyTo() {}
  },
  PronunciationAssessmentGradingSystem: {},
  PronunciationAssessmentGranularity: {},
  PropertyId: { Speech_SegmentationSilenceTimeoutMs: 31 },
  ResultReason: { NoMatch: 0, Canceled: 1, RecognizedSpeech: 3 },
  SpeechRecognizer: class {
    recognizeOnceAsync(resolve: (result: unknown) => void) {
      azure.answer = resolve;
    }
    recognized?: (sender: unknown, event: unknown) => void;
    startContinuousRecognitionAsync(started: () => void) {
      started();
    }
    stopContinuousRecognitionAsync(stopped: () => void) {
      this.recognized?.(this, { result: recognized });
      stopped();
    }
    close() {
      azure.recognizerClosed();
    }
  },
}));

const recognized = { reason: 3, properties: { getProperty: () => JSON.stringify(hello) } };

/** Starts a recording and waits until the microphone is on. */
async function recording() {
  const scorer = createAzureScorer({ get: async () => ({ token: "t", region: "r" }), forget: () => {} });
  const done = new AbortController();
  const cancel = new AbortController();
  let scored!: ReturnType<typeof scorer.score>;
  await new Promise<void>((resolve) => {
    scored = scorer.score("Hello", cancel.signal, { done: done.signal, onListening: resolve });
  });
  return { done, cancel, scored };
}

describe("ending a recording by hand", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("ends the audio shortly after, and counts only the audio sent", async () => {
    const { done, scored } = await recording();
    await vi.advanceTimersByTimeAsync(2000);
    done.abort();
    await vi.advanceTimersByTimeAsync(200);
    expect(azure.audioClosed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(50);
    expect(azure.audioClosed).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(4000);
    azure.answer(recognized);
    expect(await scored).toMatchObject({ audioSeconds: 2.3, attempt: { recognizedText: "Hello." } });
  });

  it("still scores by itself after a silence", async () => {
    const { scored } = await recording();
    await vi.advanceTimersByTimeAsync(3000);
    azure.answer(recognized);
    expect(await scored).toMatchObject({ audioSeconds: 3 });
    expect(azure.audioClosed).not.toHaveBeenCalled();
  });

  it("fails instead of waiting for ever when no answer comes", async () => {
    const { done, scored } = await recording();
    const failure = scored.catch((error: unknown) => error);
    done.abort();
    await vi.advanceTimersByTimeAsync(16_000);
    const error = await failure;
    expect(error).toBeInstanceOf(ScoreError);
    expect((error as ScoreError).failure).toMatchObject({ kind: "azure", code: "NoAnswer" });
    expect(azure.recognizerClosed).toHaveBeenCalledOnce();
  });

  it("can be cancelled while it is being scored", async () => {
    const { done, cancel, scored } = await recording();
    const failure = scored.catch((error: unknown) => error);
    done.abort();
    await vi.advanceTimersByTimeAsync(1000);
    cancel.abort();
    expect(await failure).toMatchObject({ name: "AbortError" });
  });
});

describe("free speech", () => {
  afterEach(() => void vi.clearAllMocks());

  it("lets the Learner stop to think in the middle of a sentence; reading aloud keeps Azure's own silence", async () => {
    const scorer = createAzureScorer({ get: async () => ({ token: "t", region: "r" }), forget: () => {} });
    const stop = new AbortController();
    const scored = await scorer.scoreFreeSpeech({ stop: stop.signal, cancel: new AbortController().signal, maxSeconds: 90, onListening: () => stop.abort() });
    expect(scored).toMatchObject([{ attempt: { recognizedText: "Hello." } }]);
    expect(azure.setProperty).toHaveBeenCalledWith(31, "3000");

    azure.setProperty.mockClear();
    const { cancel, scored: read } = await recording();
    cancel.abort();
    await read.catch(() => {});
    expect(azure.setProperty).not.toHaveBeenCalled();
  });
});
