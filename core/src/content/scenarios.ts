import { Reader } from "./reader";

/** `difficult`: negotiating, refusing and complaining. */
export const SCENARIO_AREAS = ["work", "everyday", "difficult"] as const;
export type ScenarioArea = (typeof SCENARIO_AREAS)[number];

/** What the partner prompt needs to know about a scenario. */
export interface ScenarioText {
  title: string;
  /** What the Learner does in it; shown before and during the conversation. */
  brief: string;
  /** Who Claude plays, for the partner prompt. */
  partner: string;
  /** The partner's first line. */
  opening: string;
}

/** A conversation the Learner can pick, with Claude as the partner. */
export interface Scenario extends ScenarioText {
  id: string;
  area: ScenarioArea;
}

export interface Scenarios {
  version: number;
  scenarios: Scenario[];
}

/** Reads and validates the conversation scenarios. Throws a ContentError listing every problem. */
export function loadScenarios(data: unknown): Scenarios {
  const r = new Reader();
  const root = r.object(data, "scenarios");
  r.noExtraKeys(root, ["version", "scenarios"], "scenarios");
  const version = r.number(root.version, "scenarios.version", { integer: true, min: 1 });
  const ids = new Set<string>();
  const scenarios = r.array(
    root.scenarios,
    "scenarios.scenarios",
    (v, p): Scenario => {
      const o = r.object(v, p);
      r.noExtraKeys(o, ["id", "area", "title", "brief", "partner", "opening"], p);
      const id = r.string(o.id, `${p}.id`);
      if (ids.has(id)) r.fail(`${p}.id`, `${id} is used twice`);
      ids.add(id);
      return {
        id,
        area: r.oneOf(o.area, SCENARIO_AREAS, `${p}.area`),
        title: r.string(o.title, `${p}.title`),
        brief: r.string(o.brief, `${p}.brief`),
        partner: r.string(o.partner, `${p}.partner`),
        opening: r.string(o.opening, `${p}.opening`),
      };
    },
    { minLength: 1 },
  );
  r.throwIfAny("Conversation scenarios");
  return { version, scenarios };
}
