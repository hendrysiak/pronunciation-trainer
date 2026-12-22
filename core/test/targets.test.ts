import { describe, expect, it } from "vitest";
import {
  DEFAULT_THRESHOLD,
  DEMOTED_RUNG,
  EXERCISE_LADDER,
  loadCatalogue,
  MAX_ACTIVE_TARGETS,
  noTargets,
  parseSettings,
  parseTargets,
  selectTargets,
  targetViews,
  thresholdFor,
  type ErrorProfile,
  type ProfileEntry,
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
      sessionScores: [],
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
      consolidating: [{ code: a!, since: NOW.toISOString() }],
      mastered: [{ code: b!, since: NOW.toISOString() }],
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
    picked.active[1]!.sessionScores = [72, 84];
    const views = targetViews(catalogue, picked, { thresholds: { [b!]: 75 } });
    expect(views).toEqual([
      expect.objectContaining({ code: a, rung: "minimal-pairs", rungNumber: 1, rungCount: 4, threshold: 80, score: null }),
      expect.objectContaining({ code: b, rung: "minimal-pairs", threshold: 75, score: 84 }),
    ]);
    expect(views[0]!.title).toBe(catalogue.items.find((i) => i.code === a)!.title);
  });
});

describe("parseTargets", () => {
  it("reads back what selectTargets made", () => {
    const [a] = hardCodes;
    const picked = selectTargets(catalogue, profile([entry(a!, 5)]), noTargets(), NOW);
    expect(parseTargets(JSON.parse(JSON.stringify(picked)), catalogue)).toEqual(picked);
  });

  it("refuses unknown codes, rungs and duplicates", () => {
    const [a] = hardCodes;
    const picked = selectTargets(catalogue, profile([entry(a!, 5)]), noTargets(), NOW);
    expect(parseTargets({ ...picked, active: [{ ...picked.active[0], code: "XX" }] }, catalogue)).toBeNull();
    expect(parseTargets({ ...picked, active: [{ ...picked.active[0], rung: "top" }] }, catalogue)).toBeNull();
    expect(parseTargets({ ...picked, demoted: [{ code: a, since: NOW.toISOString() }] }, catalogue)).toBeNull();
  });
});
