import { describe, expect, it } from "vitest";
import {
  DEFAULT_THRESHOLD,
  DEMOTED_RUNG,
  EXERCISE_LADDER,
  loadCatalogue,
  MAX_ACTIVE_TARGETS,
  MAX_TARGET_SESSIONS,
  defaultSettings,
  noTargets,
  recordSession,
  parseSettings,
  parseTargets,
  selectTargets,
  targetViews,
  thresholdFor,
  type ErrorProfile,
  type ProfileEntry,
  type Rung,
  type TargetSession,
  type Targets,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };

const catalogue = loadCatalogue(catalogueJson);
const NOW = new Date("2026-12-18T10:00:00Z");

const hardCodes = catalogue.items.filter((i) => i.measure === "hard").map((i) => i.code);
const indicativeCodes = catalogue.items.filter((i) => i.measure === "indicative").map((i) => i.code);

/** A profile entry with `errors` out of 20 opportunities; weight is the frequency, so the order is easy to read. */
function entry(code: string, errors: number | null): ProfileEntry {
  const item = catalogue.items.find((i) => i.code === code)!;
  const frequency = errors === null ? null : errors / 20;
  return {
    code,
    title: item.title,
    area: item.area,
    priority: item.priority,
    measure: item.measure,
    errors: errors ?? 0,
    opportunities: errors === null ? 4 : 20,
    frequency,
    weight: frequency,
    examples: [],
  };
}

function profile(entries: ProfileEntry[]): ErrorProfile {
  const sorted = [...entries].sort((a, b) => (b.weight ?? -1) - (a.weight ?? -1));
  return {
    from: "2026-11-21",
    to: "2026-12-18",
    hard: sorted.filter((e) => e.measure === "hard"),
    indicative: sorted.filter((e) => e.measure === "indicative"),
  };
}

const codes = (targets: Targets) => targets.active.map((t) => t.code);

describe("selectTargets", () => {
  it("picks three Targets by priority × frequency, each starting on the first rung", () => {
    const [a, b, c, d] = hardCodes;
    const picked = selectTargets(catalogue, profile([entry(a!, 2), entry(b!, 8), entry(c!, 5), entry(d!, 4)]), noTargets(), NOW);
    expect(codes(picked)).toEqual([b, c, d]);
    expect(picked.active).toHaveLength(MAX_ACTIVE_TARGETS);
    expect(picked.active[0]).toEqual({
      code: b,
      rung: EXERCISE_LADDER[0],
      since: NOW.toISOString(),
      demoted: false,
      sessions: [],
      practised: 0,
    });
  });

  it("allows at most one Target with an Indicative Measure", () => {
    const [i1, i2] = indicativeCodes;
    const [h1, h2] = hardCodes;
    const picked = selectTargets(
      catalogue,
      profile([entry(i1!, 19), entry(i2!, 18), entry(h1!, 3), entry(h2!, 2)]),
      noTargets(),
      NOW,
    );
    expect(codes(picked)).toEqual([i1, h1, h2]);
  });

  it("skips items without enough data and items with no errors", () => {
    const [a, b, c] = hardCodes;
    const picked = selectTargets(catalogue, profile([entry(a!, null), entry(b!, 0), entry(c!, 3)]), noTargets(), NOW);
    expect(codes(picked)).toEqual([c]);
  });

  it("keeps the active Targets and only fills the free places", () => {
    const [a, b, c, d] = hardCodes;
    const first = selectTargets(catalogue, profile([entry(a!, 5), entry(b!, 4)]), noTargets(), NOW);
    expect(codes(first)).toEqual([a, b]);
    const later = new Date("2026-12-20T10:00:00Z");
    // The profile changed: c and d are now worse than a and b, which stay.
    const next = selectTargets(catalogue, profile([entry(c!, 9), entry(d!, 8), entry(a!, 1), entry(b!, 1)]), first, later);
    expect(codes(next)).toEqual([a, b, c]);
    expect(next.active[0]!.since).toBe(NOW.toISOString());
    expect(next.active[2]!.since).toBe(later.toISOString());
  });

  it("brings demoted Targets back first, at the reading-aloud rung, ahead of worse new items", () => {
    const [a, b, c] = hardCodes;
    const current: Targets = { ...noTargets(), demoted: [{ code: c!, since: "2026-12-10T10:00:00.000Z" }] };
    const picked = selectTargets(catalogue, profile([entry(a!, 9), entry(b!, 8)]), current, NOW);
    expect(codes(picked)).toEqual([c, a, b]);
    expect(picked.active[0]).toMatchObject({ code: c, rung: DEMOTED_RUNG, demoted: true });
    expect(picked.demoted).toEqual([]);
  });

  it("leaves a demoted indicative Target waiting while another indicative Target is active", () => {
    const [i1, i2] = indicativeCodes;
    const [h1] = hardCodes;
    const current = selectTargets(catalogue, profile([entry(i1!, 10)]), noTargets(), NOW);
    const withDemoted: Targets = { ...current, demoted: [{ code: i2!, since: NOW.toISOString() }] };
    const picked = selectTargets(catalogue, profile([entry(i1!, 10), entry(h1!, 2)]), withDemoted, NOW);
    expect(codes(picked)).toEqual([i1, h1]);
    expect(picked.demoted.map((t) => t.code)).toEqual([i2]);
  });

  it("never picks an item that is already consolidating or mastered", () => {
    const [a, b, c] = hardCodes;
    const current: Targets = {
      ...noTargets(),
      consolidating: [{ code: a!, since: NOW.toISOString(), passed: 0 }],
      mastered: [{ code: b!, since: NOW.toISOString(), checkedAt: NOW.toISOString() }],
    };
    const picked = selectTargets(catalogue, profile([entry(a!, 9), entry(b!, 8), entry(c!, 1)]), current, NOW);
    expect(codes(picked)).toEqual([c]);
  });

  it("does not change the Targets it is given", () => {
    const [a] = hardCodes;
    const current = noTargets();
    selectTargets(catalogue, profile([entry(a!, 5)]), current, NOW);
    expect(current).toEqual(noTargets());
  });
});

describe("thresholds", () => {
  it("is 80 by default and can be overridden per catalogue item in the settings", () => {
    const [a, b] = hardCodes;
    const settings = parseSettings({ thresholds: { [a!]: 70 } }, catalogue)!;
    expect(thresholdFor(settings, a!)).toBe(70);
    expect(thresholdFor(settings, b!)).toBe(DEFAULT_THRESHOLD);
  });

  it("refuses settings with unknown items or thresholds out of range", () => {
    expect(parseSettings({ thresholds: { XX: 70 } }, catalogue)).toBeNull();
    expect(parseSettings({ thresholds: { [hardCodes[0]!]: 120 } }, catalogue)).toBeNull();
    expect(parseSettings({ thresholds: { [hardCodes[0]!]: "80" } }, catalogue)).toBeNull();
    expect(parseSettings({}, catalogue)).toBeNull();
  });
});

describe("targetViews", () => {
  it("shows each active Target with its rung, the threshold and the latest session score", () => {
    const [a, b] = hardCodes;
    const picked = selectTargets(catalogue, profile([entry(a!, 5), entry(b!, 4)]), noTargets(), NOW);
    picked.active[1]!.sessions = [session("s1", 72, false), session("s2", 84, true)];
    const views = targetViews(catalogue, picked, { thresholds: { [b!]: 75 }, keepRecordings: true });
    expect(views).toEqual([
      expect.objectContaining({ code: a, rung: "minimal-pairs", rungNumber: 1, rungCount: 4, threshold: 80, score: null, passedInARow: 0 }),
      expect.objectContaining({ code: b, rung: "minimal-pairs", threshold: 75, score: 84, passedInARow: 1 }),
    ]);
    expect(views[0]!.title).toBe(catalogue.items.find((i) => i.code === a)!.title);
  });
});

function session(id: string, score: number | null, passed: boolean, rung: Rung = "minimal-pairs"): TargetSession {
  return { id, at: NOW.toISOString(), rung, score, passed };
}

describe("recordSession", () => {
  const [a, b] = hardCodes;
  const start = () => selectTargets(catalogue, profile([entry(a!, 5), entry(b!, 4)]), noTargets(), NOW);

  it("moves a Target up a rung after two passed sessions in a row", () => {
    let { targets, promotion } = recordSession(start(), a!, session("s1", 85, true), NOW);
    expect(promotion).toBeNull();
    ({ targets, promotion } = recordSession(targets, a!, session("s2", 82, true), NOW));
    expect(promotion).toEqual({ code: a, from: "minimal-pairs", to: "reading-aloud" });
    const moved = targets.active.find((t) => t.code === a)!;
    expect(moved.rung).toBe("reading-aloud");
    expect(moved.sessions.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(targetViews(catalogue, targets, defaultSettings())[0]).toMatchObject({ score: null, passedInARow: 0 });
  });

  it("needs the two passed sessions to be consecutive", () => {
    let { targets } = recordSession(start(), a!, session("s1", 85, true), NOW);
    ({ targets } = recordSession(targets, a!, session("s2", 70, false), NOW));
    const { promotion } = recordSession(targets, a!, session("s3", 90, true), NOW);
    expect(promotion).toBeNull();
  });

  it("counts a session sent twice once", () => {
    const once = recordSession(start(), a!, session("s1", 85, true), NOW).targets;
    const again = recordSession(once, a!, session("s1", 85, true), NOW);
    expect(again.promotion).toBeNull();
    expect(again.targets).toBe(once);
  });

  it("takes the rung from the Target, not from the session", () => {
    const { targets } = recordSession(start(), a!, session("s1", 85, true, "shadowing"), NOW);
    expect(targets.active.find((t) => t.code === a)!.sessions[0]!.rung).toBe("minimal-pairs");
  });

  it("sends a Target off the top of the ladder into consolidating, freeing its place", () => {
    const picked = start();
    picked.active[0]!.rung = "free-response";
    let { targets } = recordSession(picked, a!, session("s1", 85, true, "free-response"), NOW);
    let promotion;
    ({ targets, promotion } = recordSession(targets, a!, session("s2", 90, true, "free-response"), NOW));
    expect(promotion).toEqual({ code: a, from: "free-response", to: "consolidating" });
    expect(codes(targets)).toEqual([b]);
    expect(targets.consolidating).toEqual([{ code: a, since: NOW.toISOString(), lastSession: "s2", passed: 0 }]);
  });

  it("keeps the latest sessions only", () => {
    let targets = start();
    for (let i = 0; i < MAX_TARGET_SESSIONS + 5; i++) targets = recordSession(targets, a!, session(`s${i}`, 50, false), NOW).targets;
    const kept = targets.active.find((t) => t.code === a)!;
    expect(kept.sessions).toHaveLength(MAX_TARGET_SESSIONS);
    expect(kept.sessions.at(-1)!.id).toBe(`s${MAX_TARGET_SESSIONS + 4}`);
    // The count goes on, so the cards keep going round the whole set.
    expect(kept.practised).toBe(MAX_TARGET_SESSIONS + 5);
    expect(targetViews(catalogue, targets, defaultSettings())[0]!.sessionCount).toBe(MAX_TARGET_SESSIONS + 5);
  });

  it("refuses a code that is not an active Target", () => {
    expect(() => recordSession(start(), hardCodes[3]!, session("s1", 85, true), NOW)).toThrow(/not an active Target/);
  });
});

describe("parseTargets", () => {
  it("reads back what selectTargets made", () => {
    const [a] = hardCodes;
    const picked = selectTargets(catalogue, profile([entry(a!, 5)]), noTargets(), NOW);
    expect(parseTargets(JSON.parse(JSON.stringify(picked)), catalogue)).toEqual(picked);
  });

  it("reads back sessions, and Targets stored before sessions were kept", () => {
    const [a] = hardCodes;
    const picked = selectTargets(catalogue, profile([entry(a!, 5)]), noTargets(), NOW);
    picked.active[0]!.sessions = [
      session("s1", 85, true),
      { ...session("s2", null, false), indicative: { selfAssessment: "good", claudeAgrees: null, indicator: true } },
    ];
    picked.active[0]!.practised = 2;
    expect(parseTargets(JSON.parse(JSON.stringify(picked)), catalogue)).toEqual(picked);
    const { sessions: _, practised: __, ...old } = picked.active[0]!;
    const stored = { ...picked, active: [{ ...old, sessionScores: [] }] };
    expect(parseTargets(stored, catalogue)!.active[0]).toMatchObject({ sessions: [], practised: 0 });
    const bad = { ...picked, active: [{ ...picked.active[0]!, sessions: [{ ...session("s1", 85, true), score: 120 }] }] };
    expect(parseTargets(bad, catalogue)).toBeNull();
  });

  it("refuses unknown codes, rungs and duplicates", () => {
    const [a] = hardCodes;
    const picked = selectTargets(catalogue, profile([entry(a!, 5)]), noTargets(), NOW);
    expect(parseTargets({ ...picked, active: [{ ...picked.active[0], code: "XX" }] }, catalogue)).toBeNull();
    expect(parseTargets({ ...picked, active: [{ ...picked.active[0], rung: "top" }] }, catalogue)).toBeNull();
    expect(parseTargets({ ...picked, demoted: [{ code: a, since: NOW.toISOString() }] }, catalogue)).toBeNull();
  });
});
