// Short-lived Azure Speech tokens for the browser, so the key never leaves the Worker.
// https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-speech-to-text-short#authentication

export interface SpeechToken {
  token: string;
  region: string;
  /** How long the token is valid; Azure tokens last 10 minutes. */
  expiresInSeconds: number;
}

export interface SpeechTokens {
  issue(): Promise<SpeechToken>;
}

export const AZURE_TOKEN_SECONDS = 600;

export interface AzureSpeechOptions {
  key: string;
  /** e.g. swedencentral; checked by readConfig, so the key only ever goes to Azure. */
  region: string;
  fetchFn?: typeof fetch;
}

/** Azure's Security Token Service for one Speech resource. */
export function createAzureSpeechTokens({ key, region, fetchFn = fetch }: AzureSpeechOptions): SpeechTokens {
  const url = `https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`;
  return {
    async issue() {
      const res = await fetchFn(url, {
        method: "POST",
        headers: { "Ocp-Apim-Subscription-Key": key },
        // An empty body, so the runtime sends Content-Length: 0 (STS answers 411 without it).
        body: "",
      });
      // Never the key: only the status, visible in `wrangler tail`.
      if (!res.ok) throw new Error(`Azure STS: HTTP ${res.status}`);
      const token = (await res.text()).trim();
      if (!token) throw new Error("Azure STS: empty token");
      return { token, region, expiresInSeconds: AZURE_TOKEN_SECONDS };
    },
  };
}
