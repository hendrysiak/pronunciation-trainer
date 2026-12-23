import { Reader } from "./reader";

/** Something for the Learner to try out in the app after a change. */
export interface TestItem {
  /** Its lasting name: ticks are kept by number, so one is never changed or used again. */
  number: number;
  /** The day it joined the list, `YYYY-MM-DD`. */
  added: string;
  /** Polish. */
  title: string;
  /** What to do and what to look at. Polish. */
  check: string;
}

/** Reads and validates the Test List: numbers must grow. Throws a ContentError listing every problem. */
export function loadTestList(data: unknown): TestItem[] {
  const r = new Reader();
  const root = r.object(data, "testList");
  r.noExtraKeys(root, ["items"], "testList");
  let last = 0;
  const items = r.array(root.items, "testList.items", (v, p): TestItem => {
    const o = r.object(v, p);
    r.noExtraKeys(o, ["number", "added", "title", "check"], p);
    const number = r.number(o.number, `${p}.number`, { integer: true, min: 1 });
    if (number <= last) r.fail(`${p}.number`, `${number} must be greater than the one before (${last})`);
    last = Math.max(last, number);
    const added = r.string(o.added, `${p}.added`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(added)) r.fail(`${p}.added`, "must be a day, YYYY-MM-DD");
    return { number, added, title: r.string(o.title, `${p}.title`), check: r.string(o.check, `${p}.check`) };
  });
  r.throwIfAny("Test List");
  return items;
}
