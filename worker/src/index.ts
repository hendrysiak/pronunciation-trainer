import { createAccessVerifier, type AccessVerifier } from "./access";
import { handle, notConfigured } from "./app";
import { readConfig, type Env } from "./config";
import { createAzureSpeechTokens } from "./speech-tokens";

// One verifier per isolate, so the Access keys are cached between requests.
let verifier: { key: string; value: AccessVerifier } | undefined;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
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
    return handle(req, { verifier: verifier.value, config, speechTokens });
  },
} satisfies ExportedHandler<Env>;
