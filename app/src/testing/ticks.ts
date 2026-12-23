const KEY = "tests-done";

export type Ticks = ReturnType<typeof createTicks>;

/**
 * Which items of the Test List are ticked, by number. Kept only on this device,
 * apart from the list itself, so a deploy with new items changes no tick.
 */
export function createTicks(storage: Pick<Storage, "getItem" | "setItem"> | null = browserStorage()) {
  let done: ReadonlySet<number> = read();

  function read(): ReadonlySet<number> {
    try {
      const stored: unknown = JSON.parse(storage?.getItem(KEY) ?? "[]");
      return new Set(Array.isArray(stored) ? stored.filter((n): n is number => Number.isInteger(n)) : []);
    } catch {
      return new Set();
    }
  }

  return {
    done: () => done,
    /** False if the tick could not be kept: it is then lost when the app closes. */
    set(number: number, ticked: boolean): boolean {
      const next = new Set(done);
      if (ticked) next.add(number);
      else next.delete(number);
      done = next;
      try {
        storage?.setItem(KEY, JSON.stringify([...next]));
        return storage !== null;
      } catch {
        return false;
      }
    },
  };
}

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
