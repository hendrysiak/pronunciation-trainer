import type { SaveResult } from "../attempts";
import type { Batch } from "../conversation/outbox";
import type { ModelVoice } from "../practice/model-voice";
import type { Scorer } from "../scoring/scorer";
import type { SpeakingState } from "./use-speaking";

/** What each of the three speaking exercises gets. */
export interface SpeakingExerciseProps {
  state: SpeakingState;
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  save: (batch: Batch) => Promise<SaveResult>;
  /** A step of the daily plan, which goes on afterwards. */
  inPlan?: boolean;
  /** `did`: something was said and answered, so it was not skipped. */
  onDone: (did: boolean) => void;
}
