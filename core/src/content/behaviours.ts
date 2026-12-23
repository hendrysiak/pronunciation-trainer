import { Reader } from "./reader";

/** How the partner makes a conversation harder; each one has its own lines in the partner prompt. */
export const BEHAVIOUR_IDS = ["cuts-in", "disagrees", "asks-for-detail", "misunderstands"] as const;
export type BehaviourId = (typeof BEHAVIOUR_IDS)[number];

/** A partner behaviour of a Challenging Dialogue. */
export interface Behaviour {
  id: BehaviourId;
  title: string;
  /** What to expect, for the Learner. */
  brief: string;
  /** How long the Learner can speak before the partner cuts in; without it a turn has its usual limit. */
  turnSeconds?: number;
}

export interface Behaviours {
  version: number;
  behaviours: Behaviour[];
}

/** Reads and validates the partner behaviours: every id exactly once. Throws a ContentError listing every problem. */
export function loadBehaviours(data: unknown): Behaviours {
  const r = new Reader();
  const root = r.object(data, "behaviours");
  r.noExtraKeys(root, ["version", "behaviours"], "behaviours");
  const version = r.number(root.version, "behaviours.version", { integer: true, min: 1 });
  const seen = new Set<string>();
  const behaviours = r.array(root.behaviours, "behaviours.behaviours", (v, p): Behaviour => {
    const o = r.object(v, p);
    r.noExtraKeys(o, ["id", "title", "brief", "turnSeconds"], p);
    const id = r.oneOf(o.id, BEHAVIOUR_IDS, `${p}.id`);
    if (seen.has(id)) r.fail(`${p}.id`, `${id} is used twice`);
    seen.add(id);
    return {
      id,
      title: r.string(o.title, `${p}.title`),
      brief: r.string(o.brief, `${p}.brief`),
      ...(o.turnSeconds === undefined ? {} : { turnSeconds: r.number(o.turnSeconds, `${p}.turnSeconds`, { integer: true, min: 5 }) }),
    };
  });
  for (const id of BEHAVIOUR_IDS) if (!seen.has(id)) r.fail("behaviours.behaviours", `${id} is missing`);
  r.throwIfAny("Partner behaviours");
  return { version, behaviours };
}
