import type { ReadingReport } from "@pronunciation-trainer/core";
import { describe, expect, it } from "vitest";
import type { ApiResult } from "../src/api";
import { createReadingLog } from "../src/reading/reading-log";

function setup(answer: ApiResult<never> = { kind: "error", status: 400, error: null }) {
  const sent: ReadingReport[] = [];
  const kept = new Map<string, string>();
  const log = createReadingLog({
    send: async (report) => {
      sent.push(report);
      return answer;
    },
    storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) },
    now: () => new Date(2026, 11, 23, 9),
  });
  return { log, sent, kept };
}
const words = (n: number) => Array(n).fill("word").join(" ");
const at = (chapter: number, paragraph: number) => ({ book: "gutenberg-1", chapter, paragraph });

describe("createReadingLog", () => {
  it("reports time, words and the place when reading stops", async () => {
    const { log, sent } = setup();
    log.at(at(2, 0));
    log.addSeconds(60);
    log.passed(0, words(100));
    log.passed(0, words(100));
    log.at(at(2, 1));
    log.pause();
    await log.flush();
    expect(sent).toEqual([{ id: expect.any(String), day: "2026-12-23", ...at(2, 1), seconds: 60, words: 100, exercise: null }]);
  });

  it("says nothing about a glance at a book", async () => {
    const { log, sent } = setup();
    log.at(at(0, 0));
    log.addSeconds(5);
    log.pause();
    expect(sent).toEqual([]);
  });

  it("does not count skimmed text as read", () => {
    const { log, sent } = setup();
    log.at(at(0, 0));
    log.addSeconds(30);
    log.passed(0, words(5000));
    log.pause();
    expect(sent[0]!.words).toBe(200);
  });

  it("ends the report of a chapter when the next one opens", () => {
    const { log, sent } = setup();
    log.at(at(0, 9));
    log.addSeconds(60);
    log.at(at(1, 0));
    expect(sent.map((r) => [r.chapter, r.paragraph, r.seconds])).toEqual([[0, 9, 60]]);
  });

  it("reports every five minutes, and an exercise at once", () => {
    const { log, sent } = setup();
    log.at(at(0, 0));
    for (let i = 0; i < 60; i++) log.addSeconds(5);
    expect(sent.map((r) => r.seconds)).toEqual([300]);
  });

  it("reports an exercise at once", () => {
    const { log, sent } = setup();
    log.at(at(0, 3));
    log.exercise("aloud");
    expect(sent.map((r) => r.exercise)).toEqual(["aloud"]);
  });

  it("keeps a report on the device until the server has it", async () => {
    const { log, kept } = setup({ kind: "unreachable" });
    log.at(at(0, 0));
    log.addSeconds(60);
    log.pause();
    await log.flush();
    expect(JSON.parse(kept.get("reading-reports")!)).toHaveLength(1);
  });
});
