import type { AzureUsage } from "./records";

/** Version of every stored record's shape. Bump on a breaking change. */
export const SCHEMA_VERSION = 1;

/** Body of `GET /session`: who is signed in, and this month's Azure usage. */
export interface SessionInfo {
  learnerId: string;
  email: string;
  /** Null when the data repo is not set up or did not answer. */
  azureUsage: AzureUsage | null;
}
