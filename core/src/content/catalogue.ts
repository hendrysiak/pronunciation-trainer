import { isPhoneme, parseIpa, type Phoneme } from "../phonemes";
import { Reader } from "./reader";

export const PRIORITIES = ["high", "medium-high", "medium", "low-medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

/** Starting weight of each priority; the Error Profile multiplies it by the Learner's frequency. */
export const PRIORITY_WEIGHT: Readonly<Record<Priority, number>> = {
  high: 5,
  "medium-high": 4,
  medium: 3,
  "low-medium": 2,
  low: 1,
};

export const AREAS = ["sound", "word-stress", "rhythm", "connected-speech", "intonation"] as const;
export type Area = (typeof AREAS)[number];

/** The letter every code of an area starts with (G1, A1, R2, M1, I2). */
export const AREA_CODE_LETTER: Readonly<Record<Area, string>> = {
  sound: "G",
  "word-stress": "A",
  rhythm: "R",
  "connected-speech": "M",
  intonation: "I",
};

/** hard: Azure measures it reliably; indicative: an Indicative Measure, left out of hard progress metrics. */
export const MEASURES = ["hard", "indicative"] as const;
export type Measure = (typeof MEASURES)[number];

export const LFC_STATUSES = ["core", "supports-core", "partly", "outside"] as const;
export type LfcStatus = (typeof LFC_STATUSES)[number];

export const FUNCTIONAL_LOADS = ["high", "medium", "low", "unknown", "not-applicable"] as const;
export type FunctionalLoad = (typeof FUNCTIONAL_LOADS)[number];

/** A word and its General American pronunciation in Azure en-US IPA, e.g. `dɪˈvɛləp`. */
export interface Transcribed {
  word: string;
  ipa: string;
}

export interface MinimalPair {
  a: Transcribed;
  b: Transcribed;
}

export interface Example {
  /** A word, phrase or sentence. Capitals may mark stress in prosody examples. */
  text: string;
  /** Dictionary pronunciation, one IPA word per word of `text`. */
  ipa?: string;
  /** How the phrase sounds in connected speech when that differs from the dictionary (e.g. `ˈwɑnə`). */
  realisation?: string;
  /** True when the example shows where the item does not apply (e.g. no aspiration after /s/). */
  counterExample?: boolean;
  note?: string;
}

/**
 * Picks phonemes next to a target: a phoneme, a class, or `#` for a word boundary.
 * A stressed vowel has primary or secondary stress.
 */
export const SELECTOR_CLASSES = [
  "vowel",
  "stressed-vowel",
  "unstressed-vowel",
  "consonant",
  "voiced-consonant",
  "voiceless-consonant",
  "#",
] as const;
export type Selector = Phoneme | (typeof SELECTOR_CLASSES)[number];

/** Which phonemes, in which context within a word, are opportunities for the item. */
export interface PhonemeRule {
  phonemes: Phoneme[];
  stress?: "stressed" | "unstressed";
  /** The next phoneme must match one of these. */
  before?: Selector[];
  notBefore?: Selector[];
  /** The previous phoneme must match one of these. */
  after?: Selector[];
  notAfter?: Selector[];
}

export const SIGNAL_TYPES = [
  "phoneme-score",
  "nbest-substitution",
  "vowel-duration-ratio",
  "syllable-score",
  "reduced-vowel-quality",
  "unexpected-break",
  "prosody-score",
  "fluency-score",
  "monotone",
  "self-assessment",
  "claude-comment",
] as const;
export type SignalType = (typeof SIGNAL_TYPES)[number];

/** Evidence an indicative item (or the indicative side of a hard one) is read from. */
export interface Signal {
  type: SignalType;
  /** The signal counts against the Learner when the score is below this. */
  below?: number;
  /** Least confidence Azure must report (for pause flags). */
  minConfidence?: number;
  note?: string;
}

export const PASSAGE_ANNOTATIONS = [
  "nuclear-stress",
  "contrastive-stress",
  "yes-no-question",
  "wh-question",
  "list",
] as const;
export type PassageAnnotation = (typeof PASSAGE_ANNOTATIONS)[number];

export interface PhonemeDetector {
  kind: "phoneme";
  /** A phoneme is an opportunity when any rule matches it. */
  opportunities: PhonemeRule[];
  errors: {
    /** An opportunity is an error when its phoneme score is below this… */
    scoreBelow: number;
    /** …or when Azure's NBest puts one of these first, for the expected phoneme. */
    substitutions: Partial<Record<Phoneme, Phoneme[]>>;
    /** …or when one of these is inserted right after it. */
    insertionsAfter?: Phoneme[];
  };
  /** Extra indicative evidence for a hard item (e.g. vowel length). */
  signals?: Signal[];
}

export interface WordStressDetector {
  kind: "word-stress";
  /** Every word with at least this many syllables is an opportunity. */
  opportunities: { minSyllables: number };
  signals: Signal[];
}

export interface FunctionWordDetector {
  kind: "function-word";
  /** Each listed word is an opportunity, with its expected weak form; not at the end of an utterance. */
  opportunities: { weakForms: Record<string, string>; notUtteranceFinal: boolean };
  signals: Signal[];
}

export interface WordPairDetector {
  kind: "word-pair";
  /** Two adjacent words in one utterance are an opportunity when any rule matches. */
  opportunities: { firstEndsWith: Selector[]; secondStartsWith: Selector[] }[];
  signals: Signal[];
}

export interface UtteranceDetector {
  kind: "utterance";
  /** An utterance is an opportunity when it is long enough or carries one of the passage annotations. */
  opportunities: { minWords?: number; annotations?: PassageAnnotation[] };
  signals: Signal[];
}

export type Detector =
  | PhonemeDetector
  | WordStressDetector
  | FunctionWordDetector
  | WordPairDetector
  | UtteranceDetector;

export interface CatalogueItem {
  code: string;
  title: string;
  area: Area;
  priority: Priority;
  measure: Measure;
  lfc: LfcStatus;
  functionalLoad: FunctionalLoad;
  /** What Polish speakers do. */
  error: string;
  /** Why the item has its priority. */
  rationale: string;
  /** What Azure gives for the item. */
  azure: string;
  minimalPairs: MinimalPair[];
  examples: Example[];
  detector: Detector;
  /** Numbers in the catalogue's `references`. */
  sources: number[];
  openQuestion?: string;
}

export interface Reference {
  citation: string;
  url: string;
}

export interface ContentSource {
  /** The research note the content comes from, as a repo path. */
  note: string;
  asOf: string;
}

export interface Catalogue {
  version: number;
  source: ContentSource;
  referenceAccent: string;
  references: Readonly<Record<string, Reference>>;
  /** In priority order, as in research note 11's summary table. */
  items: CatalogueItem[];
}

/**
 * Reads and validates the Error Catalogue. Throws a ContentError listing every
 * problem: unknown fields, bad enums, IPA outside Azure's en-US set, detectors
 * that do not fit the item, duplicate codes, unknown references.
 */
export function loadCatalogue(data: unknown): Catalogue {
  const r = new Reader();
  const root = r.object(data, "catalogue");
  r.noExtraKeys(root, ["version", "title", "source", "referenceAccent", "phonemeSet", "references", "items"], "catalogue");
  r.string(root.title, "catalogue.title");
  if (root.phonemeSet !== "azure-en-us-ipa") r.fail("catalogue.phonemeSet", 'must be "azure-en-us-ipa"');

  const catalogue: Catalogue = {
    version: r.number(root.version, "catalogue.version", { integer: true, min: 1 }),
    source: readSource(r, root.source, "catalogue.source"),
    referenceAccent: r.string(root.referenceAccent, "catalogue.referenceAccent"),
    references: readReferences(r, root.references, "catalogue.references"),
    items: r.array(root.items, "catalogue.items", (v, p) => readItem(r, v, p), { minLength: 1 }),
  };

  const seen = new Set<string>();
  catalogue.items.forEach((item, i) => {
    if (seen.has(item.code)) r.fail(`catalogue.items[${i}].code`, `duplicate code ${item.code}`);
    seen.add(item.code);
    item.sources.forEach((n, j) => {
      if (!(String(n) in catalogue.references)) {
        r.fail(`catalogue.items[${i}].sources[${j}]`, `reference ${n} is not in catalogue.references`);
      }
    });
  });

  r.throwIfAny("Error Catalogue");
  return catalogue;
}

/** The item with this code; throws if the catalogue has none. */
export function catalogueItem(catalogue: Catalogue, code: string): CatalogueItem {
  const item = catalogue.items.find((i) => i.code === code);
  if (!item) throw new Error(`No catalogue item ${code} in Error Catalogue v${catalogue.version}`);
  return item;
}

export function readSource(r: Reader, value: unknown, path: string): ContentSource {
  const o = r.object(value, path);
  r.noExtraKeys(o, ["note", "asOf"], path);
  const asOf = r.string(o.asOf, `${path}.asOf`);
  if (asOf && !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) r.fail(`${path}.asOf`, "must be a date as YYYY-MM-DD");
  return { note: r.string(o.note, `${path}.note`), asOf };
}

export function readReferences(r: Reader, value: unknown, path: string): Record<string, Reference> {
  const o = r.object(value, path);
  const references: Record<string, Reference> = {};
  for (const [key, ref] of Object.entries(o)) {
    if (!/^[1-9]\d*$/.test(key)) r.fail(`${path}.${key}`, "key must be a reference number");
    const ro = r.object(ref, `${path}.${key}`);
    r.noExtraKeys(ro, ["citation", "url"], `${path}.${key}`);
    const url = r.string(ro.url, `${path}.${key}.url`);
    if (url && !/^https?:\/\//.test(url)) r.fail(`${path}.${key}.url`, "must be an http(s) URL");
    references[key] = { citation: r.string(ro.citation, `${path}.${key}.citation`), url };
  }
  return references;
}

const ITEM_KEYS = [
  "code", "title", "area", "priority", "measure", "lfc", "functionalLoad", "error",
  "rationale", "azure", "minimalPairs", "examples", "detector", "sources", "openQuestion",
] as const;

function readItem(r: Reader, value: unknown, path: string): CatalogueItem {
  const o = r.object(value, path);
  r.noExtraKeys(o, ITEM_KEYS, path);
  const code = r.string(o.code, `${path}.code`);
  const area = r.oneOf(o.area, AREAS, `${path}.area`);
  const measure = r.oneOf(o.measure, MEASURES, `${path}.measure`);
  if (code && !new RegExp(`^${AREA_CODE_LETTER[area]}\\d+$`).test(code)) {
    r.fail(`${path}.code`, `${code} does not fit area ${area} (codes there start with ${AREA_CODE_LETTER[area]})`);
  }
  const detector = readDetector(r, o.detector, `${path}.detector`);
  if (measure === "hard" && detector.kind !== "phoneme") {
    r.fail(`${path}.measure`, `a hard item needs a phoneme detector (got ${detector.kind})`);
  }
  if (area === "sound" && detector.kind !== "phoneme") {
    r.fail(`${path}.detector.kind`, "a sound item needs a phoneme detector");
  }
  const openQuestion = r.optionalString(o.openQuestion, `${path}.openQuestion`);
  return {
    code,
    title: r.string(o.title, `${path}.title`),
    area,
    priority: r.oneOf(o.priority, PRIORITIES, `${path}.priority`),
    measure,
    lfc: r.oneOf(o.lfc, LFC_STATUSES, `${path}.lfc`),
    functionalLoad: r.oneOf(o.functionalLoad, FUNCTIONAL_LOADS, `${path}.functionalLoad`),
    error: r.string(o.error, `${path}.error`),
    rationale: r.string(o.rationale, `${path}.rationale`),
    azure: r.string(o.azure, `${path}.azure`),
    minimalPairs: r.array(o.minimalPairs, `${path}.minimalPairs`, (v, p) => {
      const pair = r.object(v, p);
      r.noExtraKeys(pair, ["a", "b"], p);
      return { a: readTranscribed(r, pair.a, `${p}.a`), b: readTranscribed(r, pair.b, `${p}.b`) };
    }),
    examples: r.array(o.examples, `${path}.examples`, (v, p) => readExample(r, v, p), { minLength: 1 }),
    detector,
    sources: r.array(o.sources, `${path}.sources`, (v, p) => r.number(v, p, { integer: true, min: 1 })),
    ...(openQuestion === undefined ? {} : { openQuestion }),
  };
}

/** Records a problem unless `ipa` is Azure en-US IPA, one transcription per space-separated word. */
export function checkIpa(r: Reader, ipa: string, path: string): void {
  if (ipa.trim() !== ipa || ipa.includes("  ")) r.fail(path, "must have single spaces between words only");
  if (/^\/|\/$/.test(ipa)) r.fail(path, "is written without slashes");
  for (const word of ipa.split(" ")) {
    try {
      parseIpa(word);
    } catch (e) {
      r.fail(path, (e as Error).message);
    }
  }
}

function readTranscribed(r: Reader, value: unknown, path: string): Transcribed {
  const o = r.object(value, path);
  r.noExtraKeys(o, ["word", "ipa"], path);
  const ipa = r.string(o.ipa, `${path}.ipa`);
  checkIpa(r, ipa, `${path}.ipa`);
  return { word: r.string(o.word, `${path}.word`), ipa };
}

function readExample(r: Reader, value: unknown, path: string): Example {
  const o = r.object(value, path);
  r.noExtraKeys(o, ["text", "ipa", "realisation", "counterExample", "note"], path);
  const text = r.string(o.text, `${path}.text`);
  const ipa = r.optionalString(o.ipa, `${path}.ipa`);
  const realisation = r.optionalString(o.realisation, `${path}.realisation`);
  const note = r.optionalString(o.note, `${path}.note`);
  if (ipa !== undefined) {
    checkIpa(r, ipa, `${path}.ipa`);
    const words = text.split(/\s+/).length;
    if (ipa.split(" ").length !== words) r.fail(`${path}.ipa`, `must have one transcription for each of the ${words} words of the text`);
  }
  if (realisation !== undefined) checkIpa(r, realisation, `${path}.realisation`);
  const counterExample = o.counterExample === undefined ? undefined : r.boolean(o.counterExample, `${path}.counterExample`);
  return {
    text,
    ...(ipa === undefined ? {} : { ipa }),
    ...(realisation === undefined ? {} : { realisation }),
    ...(counterExample === undefined ? {} : { counterExample }),
    ...(note === undefined ? {} : { note }),
  };
}

function readPhoneme(r: Reader, value: unknown, path: string): Phoneme {
  if (typeof value === "string" && isPhoneme(value)) return value;
  r.fail(path, `${JSON.stringify(value)} is not an Azure en-US phoneme`);
  return "ə";
}

function readSelector(r: Reader, value: unknown, path: string): Selector {
  if (typeof value === "string" && (isPhoneme(value) || (SELECTOR_CLASSES as readonly string[]).includes(value))) {
    return value as Selector;
  }
  r.fail(path, `${JSON.stringify(value)} is neither an Azure en-US phoneme nor one of ${SELECTOR_CLASSES.join(", ")}`);
  return "#";
}

function readSelectors(r: Reader, value: unknown, path: string): Selector[] | undefined {
  return value === undefined ? undefined : r.array(value, path, (v, p) => readSelector(r, v, p), { minLength: 1 });
}

function readSignal(r: Reader, value: unknown, path: string): Signal {
  const o = r.object(value, path);
  r.noExtraKeys(o, ["type", "below", "minConfidence", "note"], path);
  const below = o.below === undefined ? undefined : r.number(o.below, `${path}.below`, { min: 0, max: 100 });
  const minConfidence = o.minConfidence === undefined ? undefined : r.number(o.minConfidence, `${path}.minConfidence`, { min: 0, max: 1 });
  const note = r.optionalString(o.note, `${path}.note`);
  return {
    type: r.oneOf(o.type, SIGNAL_TYPES, `${path}.type`),
    ...(below === undefined ? {} : { below }),
    ...(minConfidence === undefined ? {} : { minConfidence }),
    ...(note === undefined ? {} : { note }),
  };
}

function readSignals(r: Reader, value: unknown, path: string): Signal[] {
  return r.array(value, path, (v, p) => readSignal(r, v, p), { minLength: 1 });
}

const DETECTOR_KINDS = ["phoneme", "word-stress", "function-word", "word-pair", "utterance"] as const;

function readDetector(r: Reader, value: unknown, path: string): Detector {
  const o = r.object(value, path);
  const kind = r.oneOf(o.kind, DETECTOR_KINDS, `${path}.kind`);
  switch (kind) {
    case "phoneme":
      return readPhonemeDetector(r, o, path);
    case "word-stress": {
      r.noExtraKeys(o, ["kind", "opportunities", "signals"], path);
      const opp = r.object(o.opportunities, `${path}.opportunities`);
      r.noExtraKeys(opp, ["minSyllables"], `${path}.opportunities`);
      return {
        kind,
        opportunities: { minSyllables: r.number(opp.minSyllables, `${path}.opportunities.minSyllables`, { integer: true, min: 2 }) },
        signals: readSignals(r, o.signals, `${path}.signals`),
      };
    }
    case "function-word": {
      r.noExtraKeys(o, ["kind", "opportunities", "signals"], path);
      const opp = r.object(o.opportunities, `${path}.opportunities`);
      r.noExtraKeys(opp, ["weakForms", "notUtteranceFinal"], `${path}.opportunities`);
      const forms = r.object(opp.weakForms, `${path}.opportunities.weakForms`);
      const weakForms: Record<string, string> = {};
      for (const [word, ipa] of Object.entries(forms)) {
        const p = `${path}.opportunities.weakForms.${word}`;
        weakForms[word] = r.string(ipa, p);
        checkIpa(r, weakForms[word], p);
      }
      if (Object.keys(weakForms).length === 0) r.fail(`${path}.opportunities.weakForms`, "must list at least one word");
      return {
        kind,
        opportunities: { weakForms, notUtteranceFinal: r.boolean(opp.notUtteranceFinal, `${path}.opportunities.notUtteranceFinal`) },
        signals: readSignals(r, o.signals, `${path}.signals`),
      };
    }
    case "word-pair": {
      r.noExtraKeys(o, ["kind", "opportunities", "signals"], path);
      return {
        kind,
        opportunities: r.array(o.opportunities, `${path}.opportunities`, (v, p) => {
          const rule = r.object(v, p);
          r.noExtraKeys(rule, ["firstEndsWith", "secondStartsWith"], p);
          return {
            firstEndsWith: readSelectors(r, rule.firstEndsWith, `${p}.firstEndsWith`) ?? [],
            secondStartsWith: readSelectors(r, rule.secondStartsWith, `${p}.secondStartsWith`) ?? [],
          };
        }, { minLength: 1 }),
        signals: readSignals(r, o.signals, `${path}.signals`),
      };
    }
    case "utterance": {
      r.noExtraKeys(o, ["kind", "opportunities", "signals"], path);
      const opp = r.object(o.opportunities, `${path}.opportunities`);
      r.noExtraKeys(opp, ["minWords", "annotations"], `${path}.opportunities`);
      const minWords = opp.minWords === undefined ? undefined : r.number(opp.minWords, `${path}.opportunities.minWords`, { integer: true, min: 1 });
      const annotations = r.optionalArray(opp.annotations, `${path}.opportunities.annotations`, (v, p) => r.oneOf(v, PASSAGE_ANNOTATIONS, p));
      if (minWords === undefined && (annotations === undefined || annotations.length === 0)) {
        r.fail(`${path}.opportunities`, "needs minWords or at least one annotation");
      }
      return {
        kind,
        opportunities: {
          ...(minWords === undefined ? {} : { minWords }),
          ...(annotations === undefined ? {} : { annotations }),
        },
        signals: readSignals(r, o.signals, `${path}.signals`),
      };
    }
  }
}

function readPhonemeDetector(r: Reader, o: Record<string, unknown>, path: string): PhonemeDetector {
  r.noExtraKeys(o, ["kind", "opportunities", "errors", "signals"], path);
  const opportunities = r.array(o.opportunities, `${path}.opportunities`, (v, p): PhonemeRule => {
    const rule = r.object(v, p);
    r.noExtraKeys(rule, ["phonemes", "stress", "before", "notBefore", "after", "notAfter"], p);
    const stress = rule.stress === undefined ? undefined : r.oneOf(rule.stress, ["stressed", "unstressed"] as const, `${p}.stress`);
    const before = readSelectors(r, rule.before, `${p}.before`);
    const notBefore = readSelectors(r, rule.notBefore, `${p}.notBefore`);
    const after = readSelectors(r, rule.after, `${p}.after`);
    const notAfter = readSelectors(r, rule.notAfter, `${p}.notAfter`);
    return {
      phonemes: r.array(rule.phonemes, `${p}.phonemes`, (x, q) => readPhoneme(r, x, q), { minLength: 1 }),
      ...(stress === undefined ? {} : { stress }),
      ...(before === undefined ? {} : { before }),
      ...(notBefore === undefined ? {} : { notBefore }),
      ...(after === undefined ? {} : { after }),
      ...(notAfter === undefined ? {} : { notAfter }),
    };
  }, { minLength: 1 });

  const targets = new Set(opportunities.flatMap((rule) => rule.phonemes));
  const errorsPath = `${path}.errors`;
  const errors = r.object(o.errors, errorsPath);
  r.noExtraKeys(errors, ["scoreBelow", "substitutions", "insertionsAfter"], errorsPath);
  const subs = r.object(errors.substitutions, `${errorsPath}.substitutions`);
  const substitutions: Partial<Record<Phoneme, Phoneme[]>> = {};
  for (const [expected, heard] of Object.entries(subs)) {
    const p = `${errorsPath}.substitutions.${expected}`;
    const key = readPhoneme(r, expected, p);
    if (isPhoneme(expected) && !targets.has(key)) r.fail(p, `/${expected}/ is not a target phoneme of any opportunity rule`);
    const list = r.array(heard, p, (v, q) => readPhoneme(r, v, q), { minLength: 1 });
    if (list.includes(key)) r.fail(p, `/${expected}/ cannot be its own substitution`);
    substitutions[key] = list;
  }
  const insertionsAfter = r.optionalArray(errors.insertionsAfter, `${errorsPath}.insertionsAfter`, (v, q) => readPhoneme(r, v, q));
  const signals = o.signals === undefined ? undefined : readSignals(r, o.signals, `${path}.signals`);
  return {
    kind: "phoneme",
    opportunities,
    errors: {
      scoreBelow: r.number(errors.scoreBelow, `${errorsPath}.scoreBelow`, { min: 1, max: 100 }),
      substitutions,
      ...(insertionsAfter === undefined ? {} : { insertionsAfter }),
    },
    ...(signals === undefined ? {} : { signals }),
  };
}
