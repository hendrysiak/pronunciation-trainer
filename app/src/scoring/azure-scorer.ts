import { attemptFromAzure, ScoringError, SUBMISSION_LIMITS, spokenWords } from "@pronunciation-trainer/core";
import type { TokenSource } from "./azure-token";
import { openMicrophone, stopStream } from "./microphone";
import { recordStream } from "./recording";
import { ScoreError, type Scored, type Scorer } from "./scorer";

/** Phoneme alternatives Azure returns for each phoneme. */
const NBEST_PHONEMES = 5;

/** Kept recording after "I'm done": people tap on the last word, and the microphone runs a little behind. */
const DONE_TAIL_MS = 250;
/** With all the audio sent, no answer in this time means there will be none. */
const DONE_ANSWER_MS = 15_000;

/**
 * In free speech Azure takes a silence this long for the end of a phrase, and ends the
 * sentence there. Its own default is shorter than the time it takes to look for a word.
 */
const FREE_SPEECH_SILENCE_MS = 3000;
/** Without a silence a phrase ends about here, so that it stays within what one Attempt can hold. */
const FREE_SPEECH_PHRASE_MS = 60_000;

type Sdk = typeof import("microsoft-cognitiveservices-speech-sdk");

/**
 * Azure Pronunciation Assessment in the browser: audio streams straight from
 * the microphone to Azure with a short-lived token and never reaches the Worker.
 */
export function createAzureScorer(tokens: TokenSource): Scorer {
  /** The SDK, a token and the open microphone; a failure before the microphone opens leaves it off. */
  async function open(referenceText: string, signal: AbortSignal) {
    // The SDK is large: load it only when the first recording starts.
    const [sdk, token] = await Promise.all([import("microsoft-cognitiveservices-speech-sdk"), tokens.get()]).catch(
      (error: unknown) => {
        throw error instanceof ScoreError ? error : new ScoreError({ kind: "unreachable" });
      },
    );
    const mic = await openMicrophone();
    if (!mic.ok) throw new ScoreError({ kind: mic.reason });
    if (signal.aborted) {
      stopStream(mic.stream);
      throw new DOMException("Recording cancelled", "AbortError");
    }

    const speechConfig = sdk.SpeechConfig.fromAuthorizationToken(token.token, token.region);
    speechConfig.speechRecognitionLanguage = "en-US";
    if (referenceText === "") {
      speechConfig.setProperty(sdk.PropertyId.Speech_SegmentationSilenceTimeoutMs, String(FREE_SPEECH_SILENCE_MS));
      speechConfig.setProperty(sdk.PropertyId.Speech_SegmentationMaximumTimeMs, String(FREE_SPEECH_PHRASE_MS));
    }
    // An empty reference text is Azure's unscripted mode, scored against what it recognises.
    const assessment = new sdk.PronunciationAssessmentConfig(
      referenceText,
      sdk.PronunciationAssessmentGradingSystem.HundredMark,
      sdk.PronunciationAssessmentGranularity.Phoneme,
      referenceText !== "",
    );
    assessment.phonemeAlphabet = "IPA";
    assessment.nbestPhonemeCount = NBEST_PHONEMES;
    assessment.enableProsodyAssessment = true;

    const audioConfig = sdk.AudioConfig.fromStreamInput(mic.stream);
    const recognizer = new sdk.SpeechRecognizer(speechConfig, audioConfig);
    assessment.applyTo(recognizer);
    const close = () => {
      recognizer.close();
      stopStream(mic.stream);
    };
    return { sdk, recognizer, audioConfig, stream: mic.stream, close };
  }

  /** A cancelled recognition as a ScoreError; a refused token is forgotten, as it will not work next time either. */
  function cancelled(sdk: Sdk, errorCode: number, errorDetails: string | undefined) {
    const code = sdk.CancellationErrorCode[errorCode] ?? String(errorCode);
    if (errorCode === sdk.CancellationErrorCode.AuthenticationFailure) tokens.forget();
    return new ScoreError({ kind: "azure", code, details: errorDetails ?? "" });
  }

  return {
    async score(referenceText, signal, { withAudio = false, done, onListening } = {}) {
      const { sdk, recognizer, audioConfig, stream, close } = await open(referenceText, signal);
      const recording = withAudio ? recordStream(stream) : null;
      // Azure bills the audio it receives: from now until the result.
      const started = Date.now();
      let audioSeconds: number | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await new Promise<import("microsoft-cognitiveservices-speech-sdk").SpeechRecognitionResult>(
          (resolve, reject) => {
            const abort = () => reject(new DOMException("Recording cancelled", "AbortError"));
            if (signal.aborted) return abort();
            signal.addEventListener("abort", abort, { once: true });
            recognizer.recognizeOnceAsync(resolve, (details) =>
              reject(new ScoreError({ kind: "azure", code: "error", details: String(details) })),
            );
            // Closing the source sends what is still buffered and then the end of the
            // audio, so Azure answers at once instead of waiting for a silence.
            const finish = () => {
              timer = setTimeout(() => {
                audioSeconds = secondsSince(started);
                audioConfig.close();
                timer = setTimeout(() => reject(new ScoreError({ kind: "azure", code: "NoAnswer", details: "" })), DONE_ANSWER_MS);
              }, DONE_TAIL_MS);
            };
            if (done?.aborted) finish();
            else done?.addEventListener("abort", finish, { once: true });
            onListening?.();
          },
        );

        if (result.reason === sdk.ResultReason.NoMatch) throw new ScoreError({ kind: "no-speech" });
        if (result.reason === sdk.ResultReason.Canceled) {
          const details = sdk.CancellationDetails.fromResult(result);
          throw cancelled(sdk, details.ErrorCode, details.errorDetails);
        }
        if (result.reason !== sdk.ResultReason.RecognizedSpeech) {
          throw new ScoreError({ kind: "unreadable", details: `Result reason ${sdk.ResultReason[result.reason]}` });
        }

        const raw = result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult) ?? "";
        audioSeconds ??= secondsSince(started);
        const { attempt, timings } = interpret(raw, referenceText);
        const audio = (await recording?.stop()) ?? undefined;
        return { attempt, audioSeconds, raw, timings, ...(audio ? { audio } : {}) } satisfies Scored;
      } finally {
        clearTimeout(timer);
        close();
      }
    },

    async scoreFreeSpeech({ stop, cancel, maxSeconds, onPhrase, onListening }) {
      const { sdk, recognizer, close } = await open("", cancel);
      const phrases: { raw: string; at: number }[] = [];
      let started = Date.now();
      try {
        await new Promise<void>((resolve, reject) => {
          let ended = false;
          const end = (error?: unknown) => {
            if (ended) return;
            ended = true;
            clearTimeout(timer);
            // Stopping flushes the last phrase into `recognized` before the callback.
            recognizer.stopContinuousRecognitionAsync(
              () => (error ? reject(error) : resolve()),
              () => (error ? reject(error) : resolve()),
            );
          };
          const timer = setTimeout(() => end(), maxSeconds * 1000);
          if (cancel.aborted) return end(new DOMException("Recording cancelled", "AbortError"));
          cancel.addEventListener("abort", () => end(new DOMException("Recording cancelled", "AbortError")), { once: true });
          if (stop.aborted) return end();
          stop.addEventListener("abort", () => end(), { once: true });
          // Phrases are long now: what is heard so far shows that it is listening.
          recognizer.recognizing = (_s, e) => onPhrase?.(e.result.text);
          recognizer.recognized = (_s, e) => {
            if (e.result.reason !== sdk.ResultReason.RecognizedSpeech) return;
            const raw = e.result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult) ?? "";
            phrases.push({ raw, at: Date.now() });
            onPhrase?.(e.result.text);
          };
          recognizer.canceled = (_s, e) => {
            if (e.reason === sdk.CancellationReason.Error) end(cancelled(sdk, e.errorCode, e.errorDetails));
          };
          recognizer.startContinuousRecognitionAsync(
            () => (started = Date.now()),
            (details) => end(new ScoreError({ kind: "azure", code: "error", details: String(details) })),
          );
          onListening?.();
        });
      } finally {
        close();
      }
      const ended = Date.now();

      // Azure bills the whole session. Each kept phrase counts from the end of the
      // last kept one; the time after it (silence, fillers) goes to the last one.
      const scored: Scored[] = [];
      let from = started;
      for (const { raw, at } of phrases) {
        const audioSeconds = Math.max(0.1, Math.round((at - from) / 100) / 10);
        let read;
        try {
          read = interpret(raw, "");
        } catch (error) {
          // A phrase of only fillers can have nothing to score; the rest still count.
          if (error instanceof ScoreError && error.failure.kind === "no-speech") continue;
          throw error;
        }
        from = at;
        const { attempt, timings } = read;
        scored.push({ attempt: { ...attempt, referenceText: attempt.recognizedText }, audioSeconds, raw, timings });
      }
      if (scored.length === 0) throw new ScoreError({ kind: "no-speech" });
      const last = scored.at(-1)!;
      last.audioSeconds = Math.min(SUBMISSION_LIMITS.audioSeconds, Math.round((last.audioSeconds + (ended - from) / 1000) * 10) / 10);
      return scored;
    },
  };
}

function secondsSince(started: number): number {
  return Math.min(SUBMISSION_LIMITS.audioSeconds, Math.round((Date.now() - started) / 100) / 10);
}

function interpret(raw: string, referenceText: string) {
  try {
    const result = JSON.parse(raw) as unknown;
    return { attempt: attemptFromAzure(result, referenceText), timings: spokenWords(result) };
  } catch (error) {
    if (error instanceof ScoringError && error.reason === "no_speech") throw new ScoreError({ kind: "no-speech" });
    if (error instanceof ScoringError && error.reason === "other_words") {
      // Free speech has no sentence to miss: a phrase with nothing to score is like silence.
      throw new ScoreError(referenceText === "" ? { kind: "no-speech" } : { kind: "other-words", heard: error.heard });
    }
    throw new ScoreError({ kind: "unreadable", details: error instanceof Error ? error.message : String(error) });
  }
}
