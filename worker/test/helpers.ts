import { loadAuditTasks, loadBehaviours, loadCatalogue, loadExerciseSets, loadGrammarCatalogue, loadGrammarCheck, loadGuessCards, loadPassage, loadRetellingTopics, loadRubrics, loadScenarios, loadSituations, loadTopics, loadWordList, trustedLexicon, trustedPhraseSets, trustedRangeCatalogue } from "@pronunciation-trainer/core";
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
import type { AccessVerifier } from "../src/access";
import type { Deps } from "../src/app";
import type { Config } from "../src/config";
import type { Limiter } from "../src/limits";
import type { JsonRequest, Llm } from "../src/llm";
import { WriteConflict, type Storage, type StoredFile } from "../src/storage";

export const config: Config = {
  accessTeamDomain: "https://team.cloudflareaccess.com",
  accessAudience: "a".repeat(64),
  ownerEmail: "owner@example.com",
  appUrl: new URL("https://app.example.com/trainer/"),
  learnerId: "learner-1",
  azureSpeech: { key: "test-azure-key", region: "swedencentral" },
  dataRepo: { token: "test-github-token", repo: "owner/data" },
  anthropicApiKey: null,
};

export const API = "https://api.example.com";

/** The shipped Error Catalogue, as the Worker loads it. */
export const catalogue = loadCatalogue(catalogueJson);

const grammar = loadGrammarCatalogue(grammarJson);

/** The shipped content. */
export const content: Deps["content"] = {
  passage: loadPassage(passageJson, catalogue),
  wordList: loadWordList(wordListJson, catalogue),
  topics: loadTopics(topicsJson),
  sets: loadExerciseSets(setsJson, catalogue),
  lexicon: trustedLexicon(lexiconJson),
  freshPrompt: freshPromptJson,
  tipPrompt: tipPromptJson,
  scenarios: loadScenarios(scenariosJson),
  behaviours: loadBehaviours(behavioursJson),
  partnerPrompt: partnerPromptJson,
  scenarioPrompt: scenarioPromptJson,
  range: trustedRangeCatalogue(rangeJson),
  grammar,
  grammarCheck: () => loadGrammarCheck(grammarCheckJson, grammar),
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

/** A POST with a JSON body, signed in as the owner. */
export function postJson(path: string, body: unknown): Request {
  return new Request(`${API}${path}`, {
    method: "POST",
    headers: asOwner({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
}

/** An Llm that answers from a list, one answer per call, and remembers the requests. */
export function fakeLlm(answers: (unknown | Error)[]): Llm & { requests: JsonRequest[] } {
  const requests: JsonRequest[] = [];
  return {
    requests,
    async json(request) {
      requests.push(request);
      const answer = answers[Math.min(requests.length - 1, answers.length - 1)];
      if (answer instanceof Error) throw answer;
      return structuredClone(answer);
    },
  };
}

/** A limiter that never refuses. */
export const noLimits: Limiter = {
  async take() {
    return { allowed: true, used: 1, limit: Infinity };
  },
};

/** Deps with no Azure and no data repo; tests add what they need. */
export const baseDeps: Deps = { verifier: fakeVerifier, config, catalogue, content, speechTokens: null, data: null, limiter: noLimits };

/** The in-memory Storage fake: files with SHAs, conflicts like GitHub's. */
export class MemoryStorage implements Storage {
  readonly files = new Map<string, StoredFile>();
  private version = 0;
  /** Runs before each write, e.g. to make another device write first. */
  beforeWrite: ((path: string) => void) | undefined;
  /** Files served as they were before the last write, like a lagging GitHub replica. */
  stale = new Map<string, StoredFile | null>();
  /** Files the archive leaves out, like an archive built before the last commit. */
  missingFromArchive = new Set<string>();

  async read(path: string): Promise<StoredFile | null> {
    if (this.stale.has(path)) return this.stale.get(path)!;
    return this.files.get(path) ?? null;
  }

  async open(path: string): Promise<Uint8Array<ArrayBuffer> | null> {
    const file = await this.read(path);
    return file && new TextEncoder().encode(file.content);
  }

  async write(path: string, content: string | Uint8Array, sha: string | null): Promise<string> {
    this.beforeWrite?.(path);
    const current = this.files.get(path);
    if ((current?.sha ?? null) !== sha) throw new WriteConflict(path);
    return this.put(path, typeof content === "string" ? content : new TextDecoder().decode(content));
  }

  async list(folder: string): Promise<string[]> {
    const prefix = `${folder}/`;
    return [...this.files.keys()].flatMap((path) =>
      path.startsWith(prefix) && !path.slice(prefix.length).includes("/") && !this.missingFromArchive.has(path) ? [path.slice(prefix.length)] : [],
    );
  }

  async readFolder(folder: string): Promise<{ path: string; content: string }[]> {
    const prefix = `${folder}/`;
    return [...this.files].flatMap(([path, file]) =>
      path.startsWith(prefix) && !this.missingFromArchive.has(path) ? [{ path, content: file.content }] : [],
    );
  }

  /** Writes as another device would, without a SHA check. */
  put(path: string, content: string): string {
    const sha = `sha-${++this.version}`;
    this.files.set(path, { content, sha });
    return sha;
  }
}
