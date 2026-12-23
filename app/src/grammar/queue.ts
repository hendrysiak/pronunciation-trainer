import { CONVERSATION_LIMITS, type AttemptSubmission, type GrammarTextRequest, type Turn } from "@pronunciation-trainer/core";
import type { ApiResult } from "../api";

const KEY = "grammar-queue";
/** Failures of Claude or the data repo after which a text is given up. */
const MAX_TRIES = 3;
/** Texts kept while the server cannot be reached; the oldest go first. */
const MAX_WAITING = 20;

type Waiting = GrammarTextRequest & { tries: number };

/**
 * Texts on their way to the grammar analysis. They are kept on this device
 * until the server has them, so talking never waits for the analysis and a
 * closed app loses none. What fails is tried again with the next text or the
 * next start of the app.
 */
export function createGrammarQueue(options: {
  send: (text: GrammarTextRequest) => Promise<ApiResult<true>>;
  /** Told how many texts are waiting whenever that changes. */
  onChange?: (waiting: number) => void;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
}) {
  const { send, onChange, storage = browserStorage() } = options;
  let waiting = read(storage);
  let sending = false;

  function change(next: Waiting[]) {
    waiting = next.slice(-MAX_WAITING);
    try {
      storage?.setItem(KEY, JSON.stringify(waiting));
    } catch {
      // No room or no storage: they are still sent while the app is open.
    }
    onChange?.(waiting.length);
  }

  async function flush(): Promise<void> {
    if (sending) return;
    sending = true;
    const tried = new Set<string>();
    for (let next; (next = waiting.find((w) => !tried.has(w.id))); ) {
      const { tries, ...text } = next;
      tried.add(text.id);
      const result = await send(text).catch((): ApiResult<true> => ({ kind: "unreachable" }));
      const without = () => waiting.filter((w) => w.id !== text.id);
      if (result.kind === "ok" || (result.kind === "error" && (result.status === 400 || result.status === 413))) {
        change(without());
      } else if (result.kind === "error" && result.status >= 500 && result.status !== 503) {
        // It may be this text: count the try and go on with the others.
        change(tries + 1 >= MAX_TRIES ? without() : waiting.map((w) => (w.id === text.id ? { ...w, tries: tries + 1 } : w)));
      } else {
        // Offline, signed out, over the daily limit or not set up: no text would get through now.
        break;
      }
    }
    sending = false;
  }

  return {
    waiting: () => waiting.length,
    add(text: GrammarTextRequest) {
      change([...waiting.filter((w) => w.id !== text.id), { ...text, tries: 0 }]);
      void flush();
    },
    flush,
  };
}

/** One spoken answer and the question it answers, as lines to analyse; null when nothing was recognised. */
export function answerLines(question: string, attempts: readonly AttemptSubmission[]): Turn[] | null {
  const text = attempts.map((a) => a.attempt.recognizedText).join(" ").trim().slice(0, CONVERSATION_LIMITS.learnerText);
  return text === "" ? null : [{ speaker: "partner", text: question }, { speaker: "learner", text }];
}

function read(storage: Pick<Storage, "getItem"> | null): Waiting[] {
  try {
    const stored: unknown = JSON.parse(storage?.getItem(KEY) ?? "[]");
    return Array.isArray(stored) ? (stored as Waiting[]).filter((w) => typeof w?.id === "string" && Array.isArray(w.lines) && typeof w.tries === "number") : [];
  } catch {
    return [];
  }
}

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
