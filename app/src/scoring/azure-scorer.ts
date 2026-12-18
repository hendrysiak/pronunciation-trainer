import { attemptFromAzure, ScoringError, SUBMISSION_LIMITS } from "@pronunciation-trainer/core";
import type { TokenSource } from "./azure-token";
import { openMicrophone, stopStream } from "./microphone";
import { ScoreError, type Scored, type Scorer } from "./scorer";

/** Phoneme alternatives Azure returns for each phoneme. */
const NBEST_PHONEMES = 5;

/**
 * Azure Pronunciation Assessment in the browser: audio streams straight from
 * the microphone to Azure with a short-lived token and never reaches the Worker.
 */
export function createAzureScorer(tokens: TokenSource): Scorer {
  return {
    async score(referenceText, signal) {
      // The SDK is large: load it only when the first recording starts.
      const [sdk, token] = await Promise.all([
        import("microsoft-cognitiveservices-speech-sdk"),
        tokens.get(),
      ]).catch((error: unknown) => {
        throw error instanceof ScoreError ? error : new ScoreError({ kind: "unreachable" });
      });
      // The microphone opens last, so no failure above leaves it on.
      const mic = await openMicrophone();
      if (!mic.ok) throw new ScoreError({ kind: mic.reason });
      if (signal.aborted) {
        stopStream(mic.stream);
        throw new DOMException("Recording cancelled", "AbortError");
      }

      const speechConfig = sdk.SpeechConfig.fromAuthorizationToken(token.token, token.region);
      speechConfig.speechRecognitionLanguage = "en-US";
      const assessment = new sdk.PronunciationAssessmentConfig(
        referenceText,
        sdk.PronunciationAssessmentGradingSystem.HundredMark,
        sdk.PronunciationAssessmentGranularity.Phoneme,
        true,
      );
      assessment.phonemeAlphabet = "IPA";
      assessment.nbestPhonemeCount = NBEST_PHONEMES;
      assessment.enableProsodyAssessment = true;

      const recognizer = new sdk.SpeechRecognizer(speechConfig, sdk.AudioConfig.fromStreamInput(mic.stream));
      assessment.applyTo(recognizer);

      // Azure bills the audio it receives: from now until the result.
      const started = Date.now();
      const done = () => {
        recognizer.close();
        stopStream(mic.stream);
      };
      try {
        const result = await new Promise<import("microsoft-cognitiveservices-speech-sdk").SpeechRecognitionResult>(
          (resolve, reject) => {
            const abort = () => reject(new DOMException("Recording cancelled", "AbortError"));
            if (signal.aborted) return abort();
            signal.addEventListener("abort", abort, { once: true });
            recognizer.recognizeOnceAsync(resolve, (details) =>
              reject(new ScoreError({ kind: "azure", code: "error", details: String(details) })),
            );
          },
        );

        if (result.reason === sdk.ResultReason.NoMatch) throw new ScoreError({ kind: "no-speech" });
        if (result.reason === sdk.ResultReason.Canceled) {
          const cancel = sdk.CancellationDetails.fromResult(result);
          const code = sdk.CancellationErrorCode[cancel.ErrorCode] ?? String(cancel.ErrorCode);
          // A refused token will not work next time either.
          if (cancel.ErrorCode === sdk.CancellationErrorCode.AuthenticationFailure) tokens.forget();
          throw new ScoreError({ kind: "azure", code, details: cancel.errorDetails ?? "" });
        }
        if (result.reason !== sdk.ResultReason.RecognizedSpeech) {
          throw new ScoreError({ kind: "unreadable", details: `Result reason ${sdk.ResultReason[result.reason]}` });
        }

        const raw = result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult) ?? "";
        const audioSeconds = Math.min(SUBMISSION_LIMITS.audioSeconds, Math.round((Date.now() - started) / 100) / 10);
        return { attempt: interpret(raw, referenceText), audioSeconds, raw } satisfies Scored;
      } finally {
        done();
      }
    },
  };
}

function interpret(raw: string, referenceText: string) {
  try {
    return attemptFromAzure(JSON.parse(raw) as unknown, referenceText);
  } catch (error) {
    if (error instanceof ScoringError && error.reason === "no_speech") throw new ScoreError({ kind: "no-speech" });
    throw new ScoreError({ kind: "unreadable", details: error instanceof Error ? error.message : String(error) });
  }
}
