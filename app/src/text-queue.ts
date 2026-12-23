import type { ApiProblem, ApiResult } from "./api";

/** Failures of Claude or the data repo after which a text is given up. */
const MAX_TRIES = 3;
/** Texts kept while the server cannot be reached; the oldest go first. */
const MAX_WAITING = 20;

/** How one try to send a text went. `kept`: it is still waiting for another try. */
export type Outcome<R> = { kind: "ok"; body: R } | { kind: "failed"; problem: ApiProblem; kept: boolean };

/**
 * Texts on their way to an analysis by Claude. They are kept on this device
 * until the server has them, so talking never waits for the analysis and a
 * closed app loses none. What fails is tried again with the next text or the
 * next start of the app.
 */
export function createTextQueue<T extends { id: string }, R>(options: {
  /** Where the texts are kept on this device. */
  key: string;
  /** Whether what was kept there is still a text. */
  isText: (value: Partial<T>) => boolean;
  send: (text: T) => Promise<ApiResult<R>>;
  /** Told how many texts are waiting whenever that changes. */
  onChange?: (waiting: number) => void;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
}) {
  const { key, isText, send, onChange, storage = browserStorage() } = options;
  type Waiting = { text: T; tries: number };
  let waiting: Waiting[] = read().map(({ tries, ...text }) => ({ text: text as unknown as T, tries }));
  let sending = false;
  /** Sent since `flush` began; a text added again gets another try at once. */
  const tried = new Set<string>();
  /** Who wants to know how a text does, by its id; forgotten when the app closes. */
  const watchers = new Map<string, (outcome: Outcome<R>) => void>();

  function read(): (T & { tries: number })[] {
    try {
      const stored: unknown = JSON.parse(storage?.getItem(key) ?? "[]");
      return Array.isArray(stored) ? (stored as (T & { tries: number })[]).filter((w) => typeof w?.id === "string" && typeof w.tries === "number" && isText(w)) : [];
    } catch {
      return [];
    }
  }

  function change(next: Waiting[]) {
    waiting = next.slice(-MAX_WAITING);
    try {
      storage?.setItem(key, JSON.stringify(waiting.map(({ text, tries }) => ({ ...text, tries }))));
    } catch {
      // No room or no storage: they are still sent while the app is open.
    }
    onChange?.(waiting.length);
  }

  async function flush(): Promise<void> {
    if (sending) return;
    sending = true;
    tried.clear();
    for (let next; (next = waiting.find((w) => !tried.has(w.text.id))); ) {
      const { tries, text } = next;
      const { id } = text;
      tried.add(id);
      const result = await send(text).catch((): ApiResult<R> => ({ kind: "unreachable" }));
      const without = () => waiting.filter((w) => w.text.id !== id);
      let blocked = false;
      if (result.kind === "ok" || (result.kind === "error" && (result.status === 400 || result.status === 413))) {
        change(without());
      } else if (result.kind === "error" && result.status >= 500 && result.status !== 503) {
        // It may be this text: count the try and go on with the others.
        change(tries + 1 >= MAX_TRIES ? without() : waiting.map((w) => (w.text.id === id ? { ...w, tries: tries + 1 } : w)));
      } else {
        // Offline, signed out, over the daily limit or not set up: no text would get through now.
        blocked = true;
      }
      watchers.get(id)?.(result.kind === "ok" ? result : { kind: "failed", problem: result, kept: waiting.some((w) => w.text.id === id) });
      if (blocked) {
        // The others were not tried, but whoever watches them must not wait for nothing.
        for (const w of waiting) if (!tried.has(w.text.id) && result.kind !== "ok") watchers.get(w.text.id)?.({ kind: "failed", problem: result, kept: true });
        break;
      }
    }
    sending = false;
  }

  return {
    waiting: () => waiting.length,
    /** `watch` is told how each try went, until the function this returns is called. */
    add(text: T, watch?: (outcome: Outcome<R>) => void): () => void {
      if (watch) watchers.set(text.id, watch);
      tried.delete(text.id);
      change([...waiting.filter((w) => w.text.id !== text.id), { text, tries: 0 }]);
      void flush();
      return () => void watchers.delete(text.id);
    },
    flush,
  };
}

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
