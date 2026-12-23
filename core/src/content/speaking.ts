// What the speaking exercises are made of: situations for Three Ways, topics
// for Retelling and cards for Without the Word.
import { bannedWords } from "../without-word";
import { Reader } from "./reader";
import { SCENARIO_AREAS, type ScenarioArea } from "./scenarios";

/** The people one message is said to in Three Ways, in this order. */
export const AUDIENCES = ["friend", "colleague", "client"] as const;
export type Audience = (typeof AUDIENCES)[number];

/** One message to say to three people; for each of them, who exactly they are. */
export interface Situation extends Record<Audience, string> {
  id: string;
  area: ScenarioArea;
  title: string;
  /** What has happened and what to get across. */
  situation: string;
}

export interface Situations {
  version: number;
  situations: Situation[];
}

export interface RetellingTopic {
  id: string;
  prompt: string;
}

export interface RetellingTopics {
  version: number;
  topics: RetellingTopic[];
}

/** A word to explain without saying it. All words are single ones, so that they can be found in a transcript. */
export interface GuessCard {
  id: string;
  area: ScenarioArea;
  word: string;
  /** The words not allowed, shown on the card. */
  banned: string[];
  /** Irregular forms and close relatives of the word and the banned ones (`drove`, `driver`); regular forms need no entry. */
  forms?: string[];
  /** Other names for the same thing that count as guessed. */
  accept?: string[];
  /** A natural way to explain it, shown afterwards. */
  example: string;
}

export interface GuessCards {
  version: number;
  cards: GuessCard[];
}

export const BANNED_WORDS = 3;

/** Reads and validates the situations of Three Ways. Throws a ContentError listing every problem. */
export function loadSituations(data: unknown): Situations {
  return load(data, "situations", "Three Ways situations", (r, o, path): Situation => {
    r.noExtraKeys(o, ["id", "area", "title", "situation", ...AUDIENCES], path);
    return {
      id: r.string(o.id, `${path}.id`),
      area: r.oneOf(o.area, SCENARIO_AREAS, `${path}.area`),
      title: r.string(o.title, `${path}.title`),
      situation: r.string(o.situation, `${path}.situation`),
      friend: r.string(o.friend, `${path}.friend`),
      colleague: r.string(o.colleague, `${path}.colleague`),
      client: r.string(o.client, `${path}.client`),
    };
  });
}

/** Reads and validates the topics of Retelling. Throws a ContentError listing every problem. */
export function loadRetellingTopics(data: unknown): RetellingTopics {
  return load(data, "topics", "Retelling topics", (r, o, path): RetellingTopic => {
    r.noExtraKeys(o, ["id", "prompt"], path);
    return { id: r.string(o.id, `${path}.id`), prompt: r.string(o.prompt, `${path}.prompt`) };
  });
}

/** Reads and validates the cards of Without the Word: also that no example breaks the rule of its own card. */
export function loadGuessCards(data: unknown): GuessCards {
  return load(data, "cards", "Without the Word cards", (r, o, path): GuessCard => {
    r.noExtraKeys(o, ["id", "area", "word", "banned", "forms", "accept", "example"], path);
    const single = (v: unknown, p: string) => {
      const word = r.string(v, p);
      if (word && !/^[a-z]+$/i.test(word)) r.fail(p, "must be a single word");
      return word;
    };
    const forms = r.optionalArray(o.forms, `${path}.forms`, single);
    const accept = r.optionalArray(o.accept, `${path}.accept`, (v, p) => r.string(v, p));
    const card: GuessCard = {
      id: r.string(o.id, `${path}.id`),
      area: r.oneOf(o.area, SCENARIO_AREAS, `${path}.area`),
      word: single(o.word, `${path}.word`),
      banned: r.array(o.banned, `${path}.banned`, single),
      ...(forms ? { forms } : {}),
      ...(accept ? { accept } : {}),
      example: r.string(o.example, `${path}.example`),
    };
    if (new Set(card.banned).size !== BANNED_WORDS) r.fail(`${path}.banned`, `must have ${BANNED_WORDS} different words`);
    if (card.banned.includes(card.word)) r.fail(`${path}.banned`, "holds the word itself");
    const said = bannedWords(card.example, card);
    if (said.length > 0) r.fail(`${path}.example`, `says ${said.join(", ")}`);
    return card;
  });
}

/** A versioned list whose entries have an id of their own. */
function load<K extends string, T extends { id: string }>(
  data: unknown,
  key: K,
  what: string,
  read: (r: Reader, o: Record<string, unknown>, path: string) => T,
): { version: number } & Record<K, T[]> {
  const r = new Reader();
  const root = r.object(data, "root");
  r.noExtraKeys(root, ["version", key], "root");
  const version = r.number(root.version, "version", { integer: true, min: 1 });
  const ids = new Set<string>();
  const list = r.array(
    root[key],
    key,
    (v, path) => {
      const entry = read(r, r.object(v, path), path);
      if (ids.has(entry.id)) r.fail(`${path}.id`, `${entry.id} is used twice`);
      ids.add(entry.id);
      return entry;
    },
    { minLength: 1 },
  );
  r.throwIfAny(what);
  return { version, [key]: list } as { version: number } & Record<K, T[]>;
}
