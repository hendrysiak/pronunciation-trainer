import type { ErrorProfile } from "./error-profile";
import type { AzureUsage, LearnerState } from "./records";

/** Version of every stored record's shape. Bump on a breaking change. */
export const SCHEMA_VERSION = 1;

/** Body of `GET /session`: who is signed in, and this month's Azure usage. */
export interface SessionInfo {
  learnerId: string;
  email: string;
  /** Null when the data repo is not set up or did not answer. */
  azureUsage: AzureUsage | null;
}

/** Body of `GET /state`: the stored state, with what is derived from it at the time of the request. */
export interface StateResponse {
  state: LearnerState;
  azureUsage: AzureUsage;
  errorProfile: ErrorProfile;
}
