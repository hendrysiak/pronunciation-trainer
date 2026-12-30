import { loadAuditTasks, loadBehaviours, loadCatalogue, loadExerciseSets, loadGrammarCheck, loadGuessCards, loadPassage, loadRetellingTopics, loadRubrics, loadScenarios, loadSituations, loadTopics, loadWordList, trustedGrammarCatalogue, trustedLexicon, trustedPhraseSets, trustedRangeCatalogue } from "@pronunciation-trainer/core";
import freshPromptJson from "../../skill/prompts/fresh-passage.v1.json";
import tipPromptJson from "../../skill/prompts/feedback-tip.v1.json";
import partnerPromptJson from "../../skill/prompts/conversation-partner.v3.json";
import scenarioPromptJson from "../../skill/prompts/scenario-writer.v1.json";
import grammarPromptJson from "../../skill/prompts/grammar-analysis.v1.json";
import rangePromptJson from "../../skill/prompts/range-analysis.v2.json";
import phrasePromptJson from "../../skill/prompts/phrase-check.v1.json";
import registerPromptJson from "../../skill/prompts/register-comment.v1.json";
import guessPromptJson from "../../skill/prompts/word-guess.v1.json";
import grammarItemsPromptJson from "../../skill/prompts/grammar-items.v2.json";
import grammarQuestionsPromptJson from "../../skill/prompts/grammar-questions.v1.json";
import grammarAnswerPromptJson from "../../skill/prompts/grammar-answer.v2.json";
import auditItemsPromptJson from "../../skill/prompts/audit-items.v1.json";
import auditCheckPromptJson from "../../skill/prompts/audit-check.v1.json";
import auditSpeakingPromptJson from "../../skill/prompts/audit-speaking.v1.json";
import auditWritingPromptJson from "../../skill/prompts/audit-writing.v1.json";
import auditReportPromptJson from "../../skill/prompts/audit-report.v1.json";
import speakingRubricJson from "../../skill/rubrics/speaking.v1.json";
import writingRubricJson from "../../skill/rubrics/writing.v1.json";
import probeRubricJson from "../../skill/rubrics/probes.v1.json";
import auditTasksJson from "../../content/audit-tasks.v1.json";
import translationPromptJson from "../../skill/prompts/word-translation.v1.json";
import sentencePromptJson from "../../skill/prompts/sentence-translation.v1.json";
import questionsPromptJson from "../../skill/prompts/comprehension-questions.v1.json";
import marksPromptJson from "../../skill/prompts/comprehension-answers.v1.json";
import behavioursJson from "../../content/partner-behaviours.v1.json";
import scenariosJson from "../../content/scenarios.v1.json";
import lexiconJson from "../../content/lexicon/lexicon.v1.json";
import catalogueJson from "../../content/error-catalogue.v1.json";
import setsJson from "../../content/exercise-sets.v1.json";
import grammarJson from "../../content/grammar-catalogue.v1.json";
import grammarCheckJson from "../../content/grammar-check.v1.json";
import rangeJson from "../../content/range-catalogue.v1.json";
import phraseSetsJson from "../../content/phrase-sets.v1.json";
import situationsJson from "../../content/three-ways.v1.json";
import retellingTopicsJson from "../../content/retelling-topics.v1.json";
import guessCardsJson from "../../content/guess-cards.v1.json";
import passageJson from "../../content/diagnostic-passage.v1.json";
import topicsJson from "../../content/free-speech-topics.v1.json";
import wordListJson from "../../content/word-list.v1.json";
import { createAccessVerifier, type AccessVerifier } from "./access";
import { handle, notConfigured, type Deps } from "./app";
import { readConfig, type Env } from "./config";
import { createGutenbergCatalogue } from "./book-catalogue";
import { createDurableSpendMeter, type ClaudeSpendCounter } from "./claude-spend";
import { createDataStore } from "./data-store";
import { createLibriVoxCatalogue } from "./narrator-catalogue";
import { createReadingStore } from "./reading-store";
import { createDurableLimiter, type DailyLimits } from "./limits";
import { createAnthropicLlm } from "./llm";
import { createAzureSpeechTokens } from "./speech-tokens";
import { createGitHubRecordings } from "./recordings";
import { createGitHubStorage } from "./storage";
import { createWorkersAiTranscriber } from "./transcriber";

export { ClaudeSpendCounter } from "./claude-spend";
export { DailyLimits } from "./limits";

interface Bindings extends Env {
  LIMITS: DurableObjectNamespace<DailyLimits>;
  CLAUDE_SPEND: DurableObjectNamespace<ClaudeSpendCounter>;
  /** Workers AI, for Whisper. */
  AI?: Ai;
}

// Read while the Worker starts, which has a limit of its own (1 s) and is not part of the 10 ms
// of CPU a request gets on the free plan. A broken catalogue fails the deploy.
const catalogue = loadCatalogue(catalogueJson);
const content: Deps["content"] = {
  passage: loadPassage(passageJson, catalogue),
  wordList: loadWordList(wordListJson, catalogue),
  topics: loadTopics(topicsJson),
  sets: loadExerciseSets(setsJson, catalogue),
  // Validated by the content tests; read here without copying its 126,000 words.
  lexicon: trustedLexicon(lexiconJson),
  freshPrompt: freshPromptJson,
  tipPrompt: tipPromptJson,
  scenarios: loadScenarios(scenariosJson),
  behaviours: loadBehaviours(behavioursJson),
  partnerPrompt: partnerPromptJson,
  scenarioPrompt: scenarioPromptJson,
  range: trustedRangeCatalogue(rangeJson),
  grammar: trustedGrammarCatalogue(grammarJson),
  // Read only when a check comes in: it is taken once in a while.
  grammarCheck: () => loadGrammarCheck(grammarCheckJson, trustedGrammarCatalogue(grammarJson)),
  grammarPrompt: grammarPromptJson,
  rangePrompt: rangePromptJson,
  phraseSets: trustedPhraseSets(phraseSetsJson),
  phrasePrompt: phrasePromptJson,
  situations: loadSituations(situationsJson),
  registerPrompt: registerPromptJson,
  retellingTopics: loadRetellingTopics(retellingTopicsJson),
  guessCards: loadGuessCards(guessCardsJson),
  guessPrompt: guessPromptJson,
  translationPrompt: translationPromptJson,
  sentencePrompt: sentencePromptJson,
  questionsPrompt: questionsPromptJson,
  marksPrompt: marksPromptJson,
  grammarItemsPrompt: grammarItemsPromptJson,
  grammarQuestionsPrompt: grammarQuestionsPromptJson,
  grammarAnswerPrompt: grammarAnswerPromptJson,
  auditTasks: loadAuditTasks(auditTasksJson),
  rubrics: loadRubrics({ speaking: speakingRubricJson, writing: writingRubricJson, probes: probeRubricJson }),
  auditPrompts: { items: auditItemsPromptJson, check: auditCheckPromptJson, speaking: auditSpeakingPromptJson, writing: auditWritingPromptJson, report: auditReportPromptJson },
};

// One verifier per isolate, so the Access keys are cached between requests.
let verifier: { key: string; value: AccessVerifier } | undefined;

export default {
  async fetch(req: Request, env: Bindings, ctx: ExecutionContext): Promise<Response> {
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
    const storage = config.dataRepo && createGitHubStorage(config.dataRepo);
    const data = storage && createDataStore(storage, config.learnerId, { catalogue });
    const reading = storage && createReadingStore(storage);
    const books = createGutenbergCatalogue();
    const narrators = createLibriVoxCatalogue();
    const limiter = createDurableLimiter(env.LIMITS);
    const spend = createDurableSpendMeter(env.CLAUDE_SPEND);
    const llm = config.anthropicApiKey
      ? createAnthropicLlm({
          apiKey: config.anthropicApiKey,
          // Counted alongside the request, which does not wait for it: neither a delay nor a failure here may cost the Learner it.
          onUsage: (usage) => ctx.waitUntil(spend.add(usage).catch((error: unknown) => console.warn("claude: spend not counted", String(error)))),
        })
      : null;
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
      narrators,
      limiter,
      llm,
      spend,
    });
  },
} satisfies ExportedHandler<Bindings>;
