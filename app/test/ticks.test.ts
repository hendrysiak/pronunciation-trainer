import { describe, expect, it } from "vitest";
import { createTicks } from "../src/testing/ticks";

function memory(stored?: string) {
  const kept = new Map<string, string>(stored === undefined ? [] : [["tests-done", stored]]);
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
}

describe("createTicks", () => {
  it("keeps ticks when the app is opened again, and takes them back", () => {
    const storage = memory();
    const ticks = createTicks(storage);
    expect(ticks.set(3, true)).toBe(true);
    ticks.set(7, true);
    expect([...createTicks(storage).done()]).toEqual([3, 7]);
    ticks.set(3, false);
    expect([...createTicks(storage).done()]).toEqual([7]);
  });

  it("starts empty when what is stored does not read", () => {
    expect(createTicks(memory("{oops")).done().size).toBe(0);
    expect(createTicks(memory('{"1":true}')).done().size).toBe(0);
  });

  it("says so when a tick cannot be kept, but still shows it", () => {
    const full = createTicks({ getItem: () => null, setItem: () => { throw new Error("full"); } });
    expect(full.set(1, true)).toBe(false);
    expect(full.done().has(1)).toBe(true);
    expect(createTicks(null).set(1, true)).toBe(false);
  });
});
