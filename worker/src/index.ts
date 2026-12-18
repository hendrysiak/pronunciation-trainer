import { createAccessVerifier, type AccessVerifier } from "./access";
import { handle, notConfigured } from "./app";
import { readConfig, type Env } from "./config";
import { createDataStore } from "./data-store";
import { createDurableLimiter, type DailyLimits } from "./limits";
import { createAzureSpeechTokens } from "./speech-tokens";
import { createGitHubStorage } from "./storage";

export { DailyLimits } from "./limits";

interface Bindings extends Env {
  LIMITS: DurableObjectNamespace<DailyLimits>;
}

// One verifier per isolate, so the Access keys are cached between requests.
let verifier: { key: string; value: AccessVerifier } | undefined;

export default {
  async fetch(req: Request, env: Bindings): Promise<Response> {
    const config = readConfig(env);
    if (!config) return notConfigured(req, env.APP_URL);
    const key = `${config.accessTeamDomain} ${config.accessAudience}`;
    if (verifier?.key !== key) {
      verifier = {
        key,
        value: createAccessVerifier({
          teamDomain: config.accessTeamDomain,
          audience: config.accessAudience,
        }),
      };
    }
    const speechTokens = config.azureSpeech && createAzureSpeechTokens(config.azureSpeech);
    const data = config.dataRepo && createDataStore(createGitHubStorage(config.dataRepo), config.learnerId);
    const limiter = createDurableLimiter(env.LIMITS);
    return handle(req, { verifier: verifier.value, config, speechTokens, data, limiter });
  },
} satisfies ExportedHandler<Bindings>;
