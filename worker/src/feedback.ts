// A Polish tip from Haiku on one recording, or a comment on a whole session.
// Haiku gets the scores as text: it cannot hear, and it is told so.
import {
  catalogueItem,
  heardInstead,
  itemCounts,
  isWeak,
  missedWords,
  pairsOf,
  readTip,
  SCHEMA_VERSION,
  soundToFix,
  tipSchema,
  type Attempt,
  type Catalogue,
  type CatalogueItem,
  type ExerciseSets,
  type FeedbackRequest,
  type Lexicon,
  type MissedWord,
  type SoundToFix,
  type TipRecord,
} from "@pronunciation-trainer/core";
import { LlmError, type Llm } from "./llm";

/** The versioned tip prompt from the skill module, with instructions for each scope. */
export interface TipPrompt {
  version: number;
  model: string;
  system: string;
  recording: string[];
  session: string[];
}

export async function giveFeedback(input: {
  llm: Llm;
  prompt: TipPrompt;
  request: FeedbackRequest;
  catalogue: Catalogue;
  sets: ExerciseSets;
  lexicon: Lexicon;
  id: string;
  learnerId: string;
  now: Date;
  signal: AbortSignal;
}): Promise<TipRecord> {
  const { llm, prompt, request, catalogue, sets, lexicon } = input;
  const { scope, code } = request;
  const item = code === null ? null : catalogueItem(catalogue, code);
  const attempts = request.attempts.map((s) => s.attempt);
  const sound = soundToFix(attempts, item, lexicon);
  const answer = await llm.json({
    purpose: "tips",
    model: prompt.model,
    system: prompt.system,
    prompt: [
      ...prompt[scope].map((line) => `- ${line}`),
      "",
      ...(item ? describeItem(item) : []),
      ...(sound ? [describeSound(sound)] : []),
      ...(item && scope === "session" ? [describeCounts(catalogue, sets, item, request, lexicon)] : []),
      "",
      ...attempts.flatMap((a, i) => [
        describeAttempt(a, i + 1),
        ...(item ? missedWords(item, pairsOf(item, sets), a, lexicon).map(describeMissed) : []),
      ]),
    ].join("\n"),
    schema: tipSchema(scope),
    maxTokens: 1000,
    signal: input.signal,
  });
  const tip = readTip(answer, scope);
  if (!tip) throw new LlmError("unusable", "the tip did not follow the schema");
  return {
    id: input.id,
    learnerId: input.learnerId,
    schemaVersion: SCHEMA_VERSION,
    createdAt: input.now.toISOString(),
    promptVersion: prompt.version,
    model: prompt.model,
    scope,
    code,
    sound,
    ...tip,
  };
}

function describeItem(item: CatalogueItem): string[] {
  const pairs = item.minimalPairs.map((p) => `${p.a.word} /${p.a.ipa}/ – ${p.b.word} /${p.b.ipa}/`);
  return [
    `Ćwiczony błąd: ${item.title}. ${item.error}`,
    ...(pairs.length > 0 ? [`Przykładowe pary: ${pairs.slice(0, 3).join("; ")}`] : []),
  ];
}

function describeSound({ word, phoneme, heard }: SoundToFix): string {
  return `Dźwięk do poprawy: /${phoneme}/ w słowie „${word}”${heard ? `; program usłyszał raczej /${heard}/` : ""}`;
}

/** How often the practised error showed up in the session, as the core's detector counts it. */
function describeCounts(catalogue: Catalogue, sets: ExerciseSets, item: CatalogueItem, request: FeedbackRequest, lexicon: Lexicon): string {
  const found = itemCounts(catalogue, sets, item.code, request.attempts, lexicon);
  return found.opportunities > 0
    ? `Ślady ćwiczonego błędu: ${found.errors} na ${found.opportunities} miejsc, w których mógł wystąpić`
    : "Ślady ćwiczonego błędu: program nie miał gdzie go zmierzyć";
}

/** A word of a minimal pair that was not said as itself; its own score can still be high. */
function describeMissed({ word, heardAs }: MissedWord): string {
  return heardAs === null ? `  nie usłyszano słowa „${word}”` : `  „${word}” zabrzmiało jak „${heardAs}”: oba słowa pary wyszły tak samo albo zamienione`;
}

/** One recording: what was to be said, what was recognised, and the weak sounds of each word. */
function describeAttempt(attempt: Attempt, n: number): string {
  const words = attempt.words.map((w) => {
    const weak = w.phonemes.filter(isWeak).map((p) => {
      const heard = heardInstead(p);
      return `/${p.phoneme}/ ${Math.round(p.accuracy)}${heard ? ` (usłyszano /${heard.phoneme}/)` : ""}`;
    });
    return `${w.word} ${Math.round(w.accuracy)}${weak.length > 0 ? ` [słabe: ${weak.join(", ")}]` : ""}`;
  });
  const { fluency, prosody } = attempt.scores;
  return [
    `Nagranie ${n}: do powiedzenia „${attempt.referenceText}”, rozpoznano „${attempt.recognizedText}”`,
    `  słowa (0–100): ${words.join("; ")}`,
    `  płynność ${Math.round(fluency)}${prosody === null ? "" : `, prozodia ${Math.round(prosody)}`}`,
  ].join("\n");
}
