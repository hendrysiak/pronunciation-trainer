import type { AccessVerifier } from "../src/access";
import type { Config } from "../src/config";

export const config: Config = {
  accessTeamDomain: "https://team.cloudflareaccess.com",
  accessAudience: "a".repeat(64),
  ownerEmail: "owner@example.com",
  appUrl: new URL("https://app.example.com/trainer/"),
  learnerId: "learner-1",
  azureSpeech: { key: "test-azure-key", region: "swedencentral" },
};

export const API = "https://api.example.com";

/** Accepts tokens of the form `valid:<email>` and rejects everything else. */
export const fakeVerifier: AccessVerifier = {
  async verify(token) {
    return token.startsWith("valid:") ? { email: token.slice("valid:".length) } : null;
  },
};

export function get(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`${API}${path}`, { headers });
}

export function asOwner(extra: Record<string, string> = {}): Record<string, string> {
  return { "Cf-Access-Jwt-Assertion": `valid:${config.ownerEmail}`, ...extra };
}

export function post(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`${API}${path}`, { method: "POST", headers });
}
