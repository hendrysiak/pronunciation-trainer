export interface Env {
  /** Secret. e.g. https://<team>.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN?: string;
  /** Secret. The Access application's AUD tag. */
  ACCESS_AUD?: string;
  /** Secret. The only email allowed through. */
  OWNER_EMAIL?: string;
  /** Var. Full URL of the PWA; its origin is the only CORS origin allowed. */
  APP_URL?: string;
  /** Var. Learner id written on every record. */
  LEARNER_ID?: string;
}

export interface Config {
  accessTeamDomain: string;
  accessAudience: string;
  ownerEmail: string;
  appUrl: URL;
  learnerId: string;
}

/** The Worker's settings, or null if any is missing: the Worker then fails closed. */
export function readConfig(env: Env): Config | null {
  const { ACCESS_TEAM_DOMAIN, ACCESS_AUD, OWNER_EMAIL, APP_URL, LEARNER_ID } = env;
  if (!ACCESS_TEAM_DOMAIN || !ACCESS_AUD || !OWNER_EMAIL || !APP_URL || !LEARNER_ID) return null;
  let appUrl: URL;
  try {
    appUrl = new URL(APP_URL);
  } catch {
    return null;
  }
  return {
    accessTeamDomain: ACCESS_TEAM_DOMAIN.replace(/\/+$/, ""),
    accessAudience: ACCESS_AUD,
    ownerEmail: OWNER_EMAIL,
    appUrl,
    learnerId: LEARNER_ID,
  };
}
