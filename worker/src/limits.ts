// Daily per-endpoint request limits, about 3× normal use, so a bug or a leaked
// session cannot run up costs. Counted in one Durable Object, which is strongly
// consistent: two requests at once cannot both take the last unit.
import { DurableObject } from "cloudflare:workers";

/** Requests allowed per UTC day, by "METHOD /path". Routes not listed get DEFAULT_DAILY_LIMIT. */
export const DAILY_LIMITS: Record<string, number> = {
  // A token lasts 10 minutes and the app caches it: about 10 a day in heavy use.
  "POST /azure/token": 100,
  // One request per scored recording: a diagnosis is ~60, a long practice day ~100.
  "POST /attempts": 300,
  // One per recording without a score; a bad evening had a few dozen.
  "POST /attempts/failed": 200,
  "POST /state/rebuild": 10,
  // Each time the app opens or an exercise ends; after a change of the Error Catalogue also once per step of the recount.
  "GET /state": 600,
  // A diagnosis is started or resumed a few times a day; each part, the answers and the end are one PATCH (~30).
  "POST /diagnoses": 20,
  "PATCH /diagnoses/:id": 200,
  // Each one is up to 3 Haiku calls; one per diagnosis, plus a few by hand.
  "POST /passages/fresh": 10,
  // One per Fresh Passage chunk (about 5 per diagnosis), sent once more if it failed.
  "POST /whisper": 30,
  // One per finished practice session: a few sessions per Target a day.
  "POST /practice": 60,
  // One per quick round card of a Target: ~10 a round, several rounds a day.
  "POST /practice/cards": 300,
  // At most 2 a session.
  "POST /practice/checks": 20,
  // At most one per quick round.
  "POST /practice/assessment": 60,
  // One per Word List card in a quick round, returns included.
  "POST /words/reviews": 300,
  // One a day per device, plus retries.
  "POST /practice-days": 20,
  "POST /words": 60,
  "POST /words/remove": 60,
  // At most one Haiku call each; 3 rounds of 10 with returns are ~50.
  "POST /phrases/check": 150,
  "POST /phrases/sets": 30,
  // One Haiku call each: a few exercises a day, plus retries.
  "POST /register/comment": 30,
  "POST /words/guess": 60,
  "POST /stories/tellings": 30,
  // One Haiku call per recording with a weak sound, and one per indicative session: ~50 on a long practice day.
  "POST /feedback": 150,
  // One per utterance: two conversations of ~20 turns a day, one of them with a Second Take.
  "POST /conversation/turn": 180,
  // One Haiku call per conversation, diagnosis or free-response answer, plus retries: ~15 on a long practice day.
  "POST /grammar/analyse": 60,
  // One Haiku call per conversation, plus retries.
  "POST /range/analyse": 30,
  "POST /range/rebuild": 10,
  "POST /grammar/check": 10,
  // Up to 2 Haiku calls a session or Target Check; about 5 a day.
  "POST /grammar/items": 20,
  // At most 6 open answers a session and 5 after a conversation, plus retries.
  "POST /grammar/answer": 120,
  "POST /grammar/practice": 30,
  // 'Start' brings at most one a day; the others can be done by hand.
  "POST /grammar/target-checks": 20,
  "POST /grammar/rebuild": 10,
  // A few own topics a day; suggestions are topped up when one is tried or removed.
  "POST /scenarios": 20,
  "POST /scenarios/suggestions": 30,
  // An audit is started a few times a year; its tasks are 3 talks, a text and at most 14 sets of questions.
  "POST /audits": 10,
  "POST /audits/external": 10,
  // One Sonnet call each, plus retries.
  "POST /audits/:id/speaking": 15,
  "POST /audits/:id/writing": 10,
  "POST /audits/:id/report": 10,
  // Up to 4 Haiku calls each.
  "POST /audits/:id/probes": 60,
  "POST /audits/:id/answers": 100,
  "POST /thresholds": 30,
  // Reading Room: a few searches and imports a day; one audio write per ~1.5 min of a chapter.
  "GET /reading/search": 100,
  "GET /reading/gutenberg/:n/epub": 20,
  "POST /reading/books": 20,
  "PUT /reading/books/:id": 20,
  // One Haiku call per tapped word: a hard chapter can have 100.
  "POST /reading/translate": 400,
  "POST /reading/translate/sentence": 200,
  // One Haiku call each: a check after a chapter or 20 minutes, plus retries.
  "POST /reading/questions": 30,
  "POST /reading/checks": 30,
  // Every 5 minutes of reading, and whenever a chapter or the book is left.
  "POST /reading/progress": 200,
  "POST /vocabulary": 200,
  "POST /vocabulary/remove": 100,
  // LibriVox is a volunteer project: a few searches a day are enough.
  "GET /reading/narrators": 50,
  "GET /reading/narrators/:n": 50,
  // Each one can start a job in the data repo.
  "POST /reading/books/:id/narrator": 20,
};
export const DEFAULT_DAILY_LIMIT = 300;

export function dailyLimit(endpoint: string): number {
  return DAILY_LIMITS[endpoint] ?? DEFAULT_DAILY_LIMIT;
}

export interface LimitResult {
  allowed: boolean;
  /** Requests counted today, this one included when allowed. */
  used: number;
  limit: number;
}

export interface Limiter {
  /** Counts one request to the endpoint today, unless the limit is reached. */
  take(endpoint: string): Promise<LimitResult>;
}

/** The UTC day of `now`, `YYYY-MM-DD`. */
export function today(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** The Durable Object that holds today's counts. Only one instance is used. */
export class DailyLimits extends DurableObject {
  /** Counts one request; a new day starts from zero and drops the old counts. */
  async take(day: string, endpoint: string, limit: number): Promise<LimitResult> {
    const storage = this.ctx.storage;
    if ((await storage.get<string>("day")) !== day) {
      await storage.deleteAll();
      await storage.put("day", day);
    }
    const key = `count:${endpoint}`;
    const used = (await storage.get<number>(key)) ?? 0;
    if (used >= limit) return { allowed: false, used, limit };
    await storage.put(key, used + 1);
    return { allowed: true, used: used + 1, limit };
  }
}

export function createDurableLimiter(
  namespace: DurableObjectNamespace<DailyLimits>,
  now: () => Date = () => new Date(),
): Limiter {
  const stub = namespace.get(namespace.idFromName("owner"));
  return {
    take: (endpoint) => stub.take(today(now()), endpoint, dailyLimit(endpoint)),
  };
}
