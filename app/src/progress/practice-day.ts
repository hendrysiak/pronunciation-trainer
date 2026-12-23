import { PRACTICE_DAY_SECONDS } from "@pronunciation-trainer/core";
import { useEffect } from "preact/hooks";
import type { ApiResult } from "../api";

const KEY = "practice-day";
const TICK_MS = 5_000;
/** With no touch, key or scroll for this long, the Learner has probably walked away. */
const IDLE_MS = 3 * 60_000;

interface Stored {
  /** The day the seconds are from. */
  day: string;
  /** Exercise time on this device. */
  seconds: number;
  /** The day counts: nothing more to measure. */
  counted: boolean;
  /** Days that count but have not reached the server. */
  unsent: string[];
}

export type PracticeDay = ReturnType<typeof createPracticeDay>;

/**
 * Decides when today counts for the streak: after a round of cards or 5 minutes
 * of exercises on this device. The server is told once a day; until it knows, the day is
 * kept here, so practice offline counts too.
 */
export function createPracticeDay(options: {
  send: (day: string) => Promise<ApiResult<unknown>>;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  now?: () => Date;
}) {
  const { send, storage = browserStorage(), now = () => new Date() } = options;
  let stored = read();
  let sending = false;

  function read(): Stored {
    try {
      const v = JSON.parse(storage?.getItem(KEY) ?? "null") as Partial<Stored> | null;
      if (v && typeof v.day === "string" && typeof v.seconds === "number" && typeof v.counted === "boolean" && Array.isArray(v.unsent)) return v as Stored;
    } catch {
      // Unreadable: start again.
    }
    return { day: "", seconds: 0, counted: false, unsent: [] };
  }

  function change(next: Stored) {
    stored = next;
    try {
      storage?.setItem(KEY, JSON.stringify(next));
    } catch {
      // No room or no storage: it still counts while the app is open.
    }
  }

  /** What is known of today; a new day starts from zero. */
  function today(): Stored {
    const day = localDay(now());
    return stored.day === day ? stored : { day, seconds: 0, counted: false, unsent: stored.unsent };
  }

  function count(current: Stored) {
    if (current.counted) return;
    change({ ...current, counted: true, unsent: [...current.unsent, current.day] });
    void flush();
  }

  async function flush(): Promise<void> {
    if (sending) return;
    sending = true;
    for (const day of stored.unsent) {
      const result = await send(day).catch((): ApiResult<unknown> => ({ kind: "unreachable" }));
      // A refused day (e.g. from a month ago) would be refused again.
      if (result.kind !== "ok" && !(result.kind === "error" && result.status === 400)) break;
      change({ ...stored, unsent: stored.unsent.filter((d) => d !== day) });
    }
    sending = false;
  }

  return {
    /** Adds exercise time. */
    addSeconds(seconds: number) {
      const current = today();
      if (current.counted) return;
      const next = { ...current, seconds: current.seconds + seconds };
      if (next.seconds >= PRACTICE_DAY_SECONDS) count(next);
      else change(next);
    },
    /** A round of cards is finished. */
    roundDone: () => count(today()),
    /** Tries again to send what the server does not have. */
    flush,
    unsent: (): readonly string[] => stored.unsent,
  };
}

/** Measures time while `exercising`: only with the app in view, and not when the Learner has walked away. */
export function usePracticeTimer(practice: PracticeDay, exercising: boolean) {
  useEffect(() => {
    if (!exercising) return;
    let touched = Date.now();
    let last = Date.now();
    const touch = () => void (touched = Date.now());
    // Scrolling counts too, also when the Reading Room follows the voice; it does not bubble, so it is captured.
    const events = ["pointerdown", "keydown", "scroll"] as const;
    for (const e of events) document.addEventListener(e, touch, { capture: true, passive: true });
    const timer = setInterval(() => {
      const now = Date.now();
      // A phone that slept wakes up with one long tick.
      const seconds = Math.min(now - last, 2 * TICK_MS) / 1000;
      last = now;
      if (document.visibilityState === "visible" && now - touched < IDLE_MS) practice.addSeconds(seconds);
    }, TICK_MS);
    return () => {
      clearInterval(timer);
      for (const e of events) document.removeEventListener(e, touch, { capture: true });
    };
  }, [practice, exercising]);
}

/** The day where the Learner is, `YYYY-MM-DD`: practice just after midnight belongs to the new day. */
export function localDay(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
