import type { RangeView } from "@pronunciation-trainer/core";
import { useEffect, useRef, useState } from "preact/hooks";
import type { ApiResult } from "../api";
import { loadRange } from "./api";

export type RangeState = RangeView | "loading" | "failed";

export interface LearnerRangeState {
  range: RangeState;
  /** A change is on its way. */
  busy: boolean;
  /** The last change did not get through. */
  changeFailed: boolean;
  /** Reads it again, e.g. after a failure. */
  reload: () => void;
  change: (request: Promise<ApiResult<RangeView>>) => Promise<void>;
}

/** The Learner's Focus Items, read again on each screen that shows them; `screen` is null on the others. */
export function useRange(apiUrl: string, screen: string | null): LearnerRangeState {
  const [range, setRange] = useState<RangeState>("loading");
  const [busy, setBusy] = useState(false);
  const [changeFailed, setChangeFailed] = useState(false);
  const [tries, setTries] = useState(0);
  /** Only the answer to the latest request counts. */
  const latest = useRef(0);

  useEffect(() => {
    if (screen === null) return;
    const mine = ++latest.current;
    setChangeFailed(false);
    setRange((old) => (old === "failed" ? "loading" : old));
    // Goes on when the Learner leaves the screen: the conversation they picked waits for it.
    void loadRange(apiUrl).then((r) => {
      if (mine !== latest.current) return;
      setRange((old) => (r.kind === "ok" ? r.body : typeof old === "object" ? old : "failed"));
    });
  }, [apiUrl, screen, tries]);

  async function change(request: Promise<ApiResult<RangeView>>) {
    const mine = ++latest.current;
    setBusy(true);
    const r = await request;
    setBusy(false);
    if (mine !== latest.current) return;
    setChangeFailed(r.kind !== "ok");
    if (r.kind === "ok") setRange(r.body);
  }

  return { range, busy, changeFailed, reload: () => setTries((n) => n + 1), change };
}
