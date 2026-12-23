import { loadTestList, type TestItem } from "@pronunciation-trainer/core";
import { useMemo, useState } from "preact/hooks";
import testListJson from "../../../content/test-list.json";
import { createTicks } from "./ticks";

const items = loadTestList(testListJson);

export interface TestListState {
  items: readonly TestItem[];
  done: ReadonlySet<number>;
  /** How many are still to be tried. */
  left: number;
  /** The last tick could not be kept on this device. */
  unsaved: boolean;
  tick: (number: number, ticked: boolean) => void;
}

/** The Test List that came with this build of the app, with the ticks from this device. */
export function useTestList(): TestListState {
  const ticks = useMemo(() => createTicks(), []);
  const [done, setDone] = useState(ticks.done);
  const [unsaved, setUnsaved] = useState(false);
  return {
    items,
    done,
    left: items.filter((i) => !done.has(i.number)).length,
    unsaved,
    tick: (number, ticked) => {
      setUnsaved(!ticks.set(number, ticked));
      setDone(ticks.done());
    },
  };
}
