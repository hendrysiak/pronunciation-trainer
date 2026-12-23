import type { LearnerReading } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useState } from "preact/hooks";
import { loadReading, sendReport } from "./api";
import { createReadingLog, type ReadingLog } from "./reading-log";

export interface ReadingState {
  status: "loading" | "loaded" | "failed";
  /** Null until it has loaded. */
  reading: LearnerReading | null;
  /** Takes in what a check answered with; null leaves it as it is. */
  set: (reading: LearnerReading | null) => void;
  log: ReadingLog;
}

/** What the Learner has read, loaded again each time `shown` turns true, and the log that adds to it. */
export function useReading(apiUrl: string, shown: boolean): ReadingState {
  const [reading, setReading] = useState<LearnerReading | null>(null);
  const [status, setStatus] = useState<ReadingState["status"]>("loading");
  const set = (next: LearnerReading | null) => {
    if (!next) return;
    setReading(next);
    setStatus("loaded");
  };
  const log = useMemo(() => createReadingLog({ send: (report) => sendReport(apiUrl, report), onReading: set }), [apiUrl]);

  // Reports left from last time, e.g. when the app was closed or offline.
  useEffect(() => void log.flush(), [log]);
  useEffect(() => {
    if (!shown) return;
    let live = true;
    void loadReading(apiUrl).then((r) => {
      if (!live) return;
      if (r.kind === "ok") set(r.body);
      // What was loaded before is still good enough.
      else setStatus((old) => (old === "loaded" ? old : "failed"));
    });
    return () => {
      live = false;
    };
  }, [apiUrl, shown]);

  return { status, reading, set, log };
}
