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
  /** Secret. Key of the Azure Speech F0 resource; used to issue 10-minute tokens. */
  AZURE_SPEECH_KEY?: string;
  /** Var. Region of that resource, e.g. swedencentral. */
  AZURE_SPEECH_REGION?: string;
  /** Secret. Claude API key of the pronunciation-trainer workspace (not read yet). */
  ANTHROPIC_API_KEY?: string;
  /** Secret. Fine-grained token for the data repo only (not read yet). */
  GITHUB_TOKEN?: string;
  /** Var. owner/name of the private data repo. */
  DATA_REPO?: string;
}

export interface Config {
  accessTeamDomain: string;
  accessAudience: string;
  ownerEmail: string;
  appUrl: URL;
  learnerId: string;
  /** Null until both the Azure key and region are set; only POST /azure/token needs it. */
  azureSpeech: { key: string; region: string } | null;
}

/** Only Cloudflare's own Access domains: the Worker fetches its signing keys from here. */
const TEAM_DOMAIN = /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/;
/** An Azure region name such as swedencentral: nothing that could turn the STS URL into another host. */
const AZURE_REGION = /^[a-z0-9]+$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The Worker's settings, or null if any is missing or malformed: the Worker then fails closed. */
export function readConfig(env: Env): Config | null {
  const { ACCESS_TEAM_DOMAIN, ACCESS_AUD, OWNER_EMAIL, APP_URL, LEARNER_ID } = env;
  if (!ACCESS_TEAM_DOMAIN || !ACCESS_AUD || !OWNER_EMAIL || !APP_URL || !LEARNER_ID) return null;
  const accessTeamDomain = ACCESS_TEAM_DOMAIN.trim().replace(/\/+$/, "").toLowerCase();
  if (!TEAM_DOMAIN.test(accessTeamDomain)) return null;
  const ownerEmail = OWNER_EMAIL.trim();
  if (!EMAIL.test(ownerEmail)) return null;
  const accessAudience = ACCESS_AUD.trim();
  if (!/^[0-9a-f]{64}$/.test(accessAudience)) return null;
  let appUrl: URL;
  try {
    appUrl = new URL(APP_URL);
  } catch {
    return null;
  }
  if (appUrl.protocol !== "https:") return null;
  return {
    accessTeamDomain,
    accessAudience,
    ownerEmail,
    appUrl,
    learnerId: LEARNER_ID,
    azureSpeech: readAzureSpeech(env),
  };
}

function readAzureSpeech({ AZURE_SPEECH_KEY, AZURE_SPEECH_REGION }: Env): Config["azureSpeech"] {
  const key = AZURE_SPEECH_KEY?.trim();
  const region = AZURE_SPEECH_REGION?.trim().toLowerCase();
  if (!key || !region || !AZURE_REGION.test(region)) return null;
  return { key, region };
}
