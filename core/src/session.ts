/** Version of every stored record's shape. Bump on a breaking change. */
export const SCHEMA_VERSION = 1;

/** Body of `GET /session`: who is signed in. Later tickets add usage and limits. */
export interface SessionInfo {
  learnerId: string;
  email: string;
}
