import { describe, expect, it } from "vitest";
import {
  applyReportGrammarTargets,
  applyReportTargets,
  AUDIT_SKILLS,
  defaultSettings,
  emptyGrammar,
  emptyState,
  errorProfile,
  grammarProfile,
  loadCatalogue,
  loadGrammarCatalogue,
  noGrammarTargets,
  noTargets,
  parseGrammarTargets,
  parseTargets,
  readAuditReport,
  reportChoices,
  selectTargets,
  thresholdEvidence,
  type ActiveTarget,
  type AuditReport,
  type ReportChoices,
  type TargetCheck,
  type TargetSession,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };

const catalogue = loadCatalogue(catalogueJson);
const grammarCatalogue = loadGrammarCatalogue(grammarJson);
const NOW = new Date("2026-12-23T10:00:00.000Z");
const hard = catalogue.items.filter((i) => i.measure === "hard").map((i) => i.code).slice(0, 5) as [string, string, string, string, string];
const [G1, G2, G3] = grammarCatalogue.items.map((i) => i.code) as [string, string, string];

const session = (id: string, at: string, score: number, passed = false): TargetSession => ({ id, at, rung: "reading-aloud", score, passed });
const active = (code: string, sessions: TargetSession[] = [], practised = sessions.length): ActiveTarget => ({ code, rung: "reading-aloud", since: "2026-12-01T10:00:00.000Z", demoted: false, sessions, practised });
const check = (code: string, score: number, passed: boolean): TargetCheck => ({ id: `${code}-${score}`, code, at: NOW.toISOString(), score, passed, from: "consolidating", to: passed ? "consolidating" : "active" });

const state = emptyState("owner", catalogue);
const profile = errorProfile(catalogue, { ...state, days: { "2026-12-23": { ids: [], seconds: 0, natural: 0, items: Object.fromEntries(hard.map((code, i) => [code, { errors: 15 - i, opportunities: 20, examples: [] }])) } as never } }, NOW);
const grammar = grammarProfile(grammarCatalogue, { ...emptyGrammar("owner"), days: { "2026-12-23": Object.fromEntries([G1, G2, G3].map((code) => [code, { errors: 4, opportunities: 8, examples: [] }])) } }, NOW);
const report = (targets: string[], grammarTargets: string[]) => {
  const pick = (code: string) => ({ code, title: code, reason: "Bo tak." });
  return { text: { targets: targets.map(pick), grammarTargets: grammarTargets.map(pick) } } as unknown as AuditReport;
};

describe("the choices of a report", () => {
  it("leaves out Targets in progress, coming back or finished", () => {
    const targets = { ...noTargets(), active: [active(hard[0], [], 3), active(hard[1])], consolidating: [{ code: hard[2], since: NOW.toISOString(), passed: 0 }] };
    const grammarTargets = { ...noGrammarTargets("owner"), mastered: [{ code: G1, since: NOW.toISOString(), checkedAt: NOW.toISOString() }] };
    const choices = reportChoices({ catalogue, profile, targets, settings: defaultSettings(), grammar, grammarTargets, now: NOW });
    const codes = choices.targets.map((t) => t.code);
    expect(codes).toEqual(expect.arrayContaining([hard[1], hard[3], hard[4]]));
    expect(codes).toHaveLength(3);
    expect(choices.grammarTargets.map((t) => t.code).sort()).toEqual([G2, G3].sort());
  });

  it("doubts the threshold of a Target stuck for two weeks, and of one that failed a check", () => {
    const old = [1, 5, 9, 14].map((day) => session(`s${day}`, `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`, 70 + day / 10));
    const targets = { ...noTargets(), active: [active(hard[0], old), active(hard[1], old.slice(1))], checks: [check(hard[2], 72, false), check(hard[3], 90, true)] };
    expect(thresholdEvidence(catalogue, targets, { ...defaultSettings(), thresholds: { [hard[2]]: 75 } }, NOW)).toMatchObject([
      { code: hard[0], kind: "stuck", threshold: 80, scores: [70, 71, 71, 71] },
      { code: hard[2], kind: "relapsed", threshold: 75, scores: [72] },
    ]);
  });
});

describe("readAuditReport", () => {
  const choices: ReportChoices = {
    targets: hard.slice(0, 4).map((code) => ({ code, title: `T ${code}`, errors: 5, opportunities: 10 })),
    grammarTargets: [{ code: G1, title: "G", errors: 2, opportunities: 5 }],
    thresholds: [
      { code: hard[0], title: "A", threshold: 80, kind: "stuck", scores: [72] },
      { code: hard[1], title: "B", threshold: 80, kind: "relapsed", scores: [70] },
    ],
  };
  const answer = {
    summary: "Jest dobrze.",
    skills: Object.fromEntries(AUDIT_SKILLS.map((s) => [s, { comment: "Poziom B2.", suggestion: "Czytaj." }])),
    phonology: "W przybliżeniu.",
    effectiveness: "Za wcześnie.",
    targets: [{ code: hard[2], reason: "Ważny." }, { code: "X99", reason: "Nie ma go." }],
    grammarTargets: [{ code: G1, reason: "Częsty." }],
    thresholds: [],
  };

  it("drops picks that were not offered and fills up to two Targets", () => {
    expect(readAuditReport(answer, choices)!.targets).toEqual([
      { code: hard[2], title: `T ${hard[2]}`, reason: "Ważny." },
      { code: hard[0], title: `T ${hard[0]}`, reason: "Kolejny w profilu. Błędy: 5, okazje: 10." },
    ]);
    expect(readAuditReport({ ...answer, targets: choices.targets.map(({ code }) => ({ code, reason: "Tak." })) }, choices)!.targets).toHaveLength(3);
  });

  it("keeps a threshold proposal only when it follows from the scores", () => {
    const to = (a: number, b: number) => readAuditReport({ ...answer, thresholds: [{ code: hard[0], to: a, reason: "Utknął." }, { code: hard[1], to: b, reason: "Wrócił." }] }, choices)!.thresholds;
    expect(to(74, 85)).toEqual([
      { code: hard[0], title: "A", reason: "Utknął.", from: 80, to: 74 },
      { code: hard[1], title: "B", reason: "Wrócił.", from: 80, to: 85 },
    ]);
    expect(to(85, 75)).toEqual([]);
    expect(to(60, 95)).toEqual([]);
  });

  it("is null when a text is missing", () => {
    expect(readAuditReport({ ...answer, summary: "" }, choices)).toBeNull();
    expect(readAuditReport({ ...answer, skills: { ...answer.skills, writing: {} } }, choices)).toBeNull();
  });
});

describe("applying a report", () => {
  it("puts its Targets first in the queue; those nobody has practised give way", () => {
    const before = { ...noTargets(), active: [active(hard[0], [], 4), active(hard[1]), active(hard[2])] };
    const queued = applyReportTargets(before, report([hard[4], hard[3], hard[2]], []));
    expect(queued).toMatchObject({ active: [{ code: hard[0] }, { code: hard[2] }], queued: [hard[4], hard[3]] });
    const after = selectTargets(catalogue, profile, queued, NOW);
    expect(after.active.map((t) => t.code)).toEqual([hard[0], hard[2], hard[4]]);
    expect(after.queued).toEqual([hard[3]]);
    // It stays in the stored document, and a second time changes nothing.
    expect(parseTargets(JSON.parse(JSON.stringify(after)), catalogue)).toEqual(after);
    expect(selectTargets(catalogue, profile, applyReportTargets({ ...after, active: after.active.map((t) => ({ ...t, practised: 1 })) }, report([hard[4], hard[3], hard[2]], [])), NOW).queued).toEqual([hard[3]]);
  });

  it("drops a queued code that is unknown or already taken instead of losing the Targets", () => {
    const stored = { ...noTargets(), active: [active(hard[0])], queued: [hard[0], "X99", hard[1]] };
    expect(parseTargets(stored, catalogue)).toMatchObject({ active: [{ code: hard[0] }], queued: [hard[1]] });
  });

  it("does the same for Grammar Targets", () => {
    const inProgress = { code: G1, rung: "correct" as const, since: NOW.toISOString(), sessions: [{ id: "s", at: NOW.toISOString(), rung: "correct" as const, correct: 3, total: 6, passed: false }] };
    const untouched = { code: G2, rung: "recognise" as const, since: NOW.toISOString(), sessions: [] };
    const after = applyReportGrammarTargets({ ...noGrammarTargets("owner"), active: [inProgress, untouched] }, report([], [G3, G2]), grammar, NOW);
    expect(after.active.map((t) => t.code)).toEqual([G1, G2]);
    expect(after.queued).toEqual([G3]);
    expect(parseGrammarTargets(JSON.parse(JSON.stringify(after)))).toEqual(after);
  });
});
