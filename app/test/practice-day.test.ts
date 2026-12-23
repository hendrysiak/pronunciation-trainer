import { describe, expect, it } from "vitest";
import type { ApiResult } from "../src/api";
import { createPracticeDay, localDay } from "../src/progress/practice-day";

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

function memory() {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
}

function setup(answers: ApiResult<unknown>[] = [], storage = memory()) {
  const sent: string[] = [];
  const clock = { now: new Date(2026, 11, 22, 18, 0) };
  const create = () =>
    createPracticeDay({ send: async (day) => (sent.push(day), answers.shift() ?? { kind: "ok", body: null }), storage, now: () => clock.now });
  return { sent, clock, create, practice: create() };
}

describe("createPracticeDay", () => {
  it("counts the day after 5 minutes of exercises, once", async () => {
    const { practice, sent } = setup();
    practice.addSeconds(200);
    practice.addSeconds(99);
    expect(sent).toEqual([]);
    practice.addSeconds(1);
    practice.addSeconds(400);
    practice.roundDone();
    await settle();
    expect(sent).toEqual(["2026-12-22"]);
    expect(practice.unsent()).toEqual([]);
  });

  it("counts the day after one round", async () => {
    const { practice, sent } = setup();
    practice.roundDone();
    await settle();
    expect(sent).toEqual(["2026-12-22"]);
  });

  it("goes on with the time after the app was closed, but not on the next day", async () => {
    const { practice, create, clock, sent } = setup();
    practice.addSeconds(200);
    create().addSeconds(50);
    clock.now = new Date(2026, 11, 23, 0, 5);
    const next = create();
    next.addSeconds(100);
    expect(sent).toEqual([]);
    next.addSeconds(200);
    await settle();
    expect(sent).toEqual(["2026-12-23"]);
  });

  it("keeps a day practised offline until the server has it", async () => {
    const { practice, create, clock, sent } = setup([{ kind: "unreachable" }]);
    practice.roundDone();
    await settle();
    expect(practice.unsent()).toEqual(["2026-12-22"]);
    clock.now = new Date(2026, 11, 23, 9, 0);
    const next = create();
    next.addSeconds(10);
    await next.flush();
    expect(sent).toEqual(["2026-12-22", "2026-12-22"]);
    expect(next.unsent()).toEqual([]);
  });

  it("drops a day the server refuses, and works without storage", async () => {
    const { practice } = setup([{ kind: "error", status: 400, error: "invalid_day" }]);
    practice.roundDone();
    await settle();
    expect(practice.unsent()).toEqual([]);
    const sent: string[] = [];
    createPracticeDay({ send: async (d) => (sent.push(d), { kind: "ok", body: null }), storage: null }).roundDone();
    expect(sent).toHaveLength(1);
  });
});

describe("localDay", () => {
  it("is the day on the Learner's clock", () => {
    expect(localDay(new Date(2026, 0, 5, 0, 1))).toBe("2026-01-05");
  });
});
