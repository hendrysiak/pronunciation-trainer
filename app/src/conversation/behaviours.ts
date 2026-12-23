import { loadBehaviours, type Behaviour, type BehaviourId } from "@pronunciation-trainer/core";
import behavioursJson from "../../../content/partner-behaviours.v1.json";

/** The ways a partner can make a conversation harder. */
export const { behaviours } = loadBehaviours(behavioursJson);

export const behaviourOf = (id: BehaviourId | null): Behaviour | null => behaviours.find((b) => b.id === id) ?? null;
