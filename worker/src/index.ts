import { loadCatalogue, loadPassage, loadScenarios, loadTopics, loadWordList, trustedLexicon, trustedRangeCatalogue } from "@pronunciation-trainer/core";
import freshPromptJson from "../../skill/prompts/fresh-passage.v1.json";
import tipPromptJson from "../../skill/prompts/feedback-tip.v1.json";
import partnerPromptJson from "../../skill/prompts/conversation-partner.v2.json";
import scenarioPromptJson from "../../skill/prompts/scenario-writer.v1.json";
import scenariosJson from "../../content/scenarios.v1.json";
import lexiconJson from "../../content/lexicon/lexicon.v1.json";
import catalogueJson from "../../content/error-catalogue.v1.json";
import rangeJson from "../../content/range-catalogue.v1.json";
import passageJson from "../../content/diagnostic-passage.v1.json";
import topicsJson from "../../content/free-speech-topics.v1.json";
import wordListJson from "../../content/word-list.v1.json";
import { createAccessVerifier, type AccessVerifier } from "./access";
import { handle, notConfigured, type Deps } from "./app";
import { readConfig, type Env } from "./config";
import { createGutenbergCatalogue } from "./book-catalogue";
import { createDataStore } from "./data-store";
import { createReadingStore } from "./reading-store";
import { createDurableLimiter, type DailyLimits } from "./limits";
import { createAnthropicLlm } from "./llm";
import { createAzureSpeechTokens } from "./speech-tokens";
import { createGitHubRecordings } from "./recordings";
import { createGitHubStorage } from "./storage";
import { createWorkersAiTranscriber } from "./transcriber";

export { DailyLimits } from "./limits";

interface Bindings extends Env {
  LIMITS: DurableObjectNamespace<DailyLimits>;
  /** Workers AI, for Whisper. */
  AI?: Ai;
}

// Validated once per isolate; a broken catalogue fails loudly at the first request.
let catalogue: ReturnType<typeof loadCatalogue> | undefined;
let content: Deps["content"] | undefined;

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
    catalogue ??= loadCatalogue(catalogueJson);
    content ??= {
      passage: loadPassage(passageJson, catalogue),
      wordList: loadWordList(wordListJson, catalogue),
      topics: loadTopics(topicsJson),
      // Validated by the content tests; read here without copying its 126,000 words.
      lexicon: trustedLexicon(lexiconJson),
      freshPrompt: freshPromptJson,
      tipPrompt: tipPromptJson,
      scenarios: loadScenarios(scenariosJson),
      partnerPrompt: partnerPromptJson,
      scenarioPrompt: scenarioPromptJson,
      range: trustedRangeCatalogue(rangeJson),
    };
    const storage = config.dataRepo && createGitHubStorage(config.dataRepo);
    const data = storage && createDataStore(storage, config.learnerId, { catalogue });
    const reading = storage && createReadingStore(storage);
    const books = createGutenbergCatalogue();
    const limiter = createDurableLimiter(env.LIMITS);
    const llm = config.anthropicApiKey ? createAnthropicLlm(config.anthropicApiKey) : null;
    const recordings = config.dataRepo && createGitHubRecordings(config.dataRepo);
    const transcriber = env.AI ? createWorkersAiTranscriber(env.AI) : null;
    return handle(req, {
      verifier: verifier.value,
      config,
      catalogue,
      content,
      speechTokens,
      data,
      recordings,
      transcriber,
      reading,
      books,
      limiter,
      llm,
    });
  },
} satisfies ExportedHandler<Bindings>;
