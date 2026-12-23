import { sectionsFor, type Book, type NarratorResponse, type Recording } from "@pronunciation-trainer/core";
import { useState } from "preact/hooks";
import { strings } from "../strings";
import type { ApiResult, ReadingApi } from "./api";
import { problem } from "./problem";

/** What the narrator has of a chapter. */
export type NarrationStatus = "ready" | "matching" | "failed" | "none";

/** By the request and what the matching has done: whether this chapter can be played, or may still come. */
export function narrationStatus(book: Book, chapter: number, narrator: NarratorResponse | null): NarrationStatus {
  const request = narrator?.request;
  if (!request) return "none";
  const done = narrator.status?.recording === request.recording ? narrator.status.sections : {};
  if (Object.values(done).some(({ chapters }) => chapters.includes(chapter))) return "ready";
  if (narrator.status?.finished !== request.requestedAt) return "matching";
  const likely = sectionsFor(book, chapter, request.sections);
  return likely.every((n) => Object.hasOwn(done, n)) ? "failed" : "none";
}

/** Finds LibriVox recordings of the book, and has the one the Learner picks matched to it, a few sections at a time. */
export function Narrator(props: { api: ReadingApi; book: Book; chapter: number; narrator: NarratorResponse | null; onChange: (narrator: NarratorResponse) => void }) {
  const { api, book, chapter, narrator, onChange } = props;
  const s = strings.reading.narrator;
  const [found, setFound] = useState<Recording[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const request = narrator?.request ?? null;
  const status = narrationStatus(book, chapter, narrator);

  async function run<T>(task: Promise<ApiResult<T>>): Promise<T | null> {
    setBusy(true);
    setMessage(null);
    const result = await task;
    setBusy(false);
    if (result.kind === "ok") return result.value;
    setMessage(result.kind === "error" && result.error === "catalogue_unavailable" ? s.unavailable : problem(result));
    return null;
  }

  async function search() {
    const recordings = await run(api.recordings(book.title, book.author));
    if (recordings) setFound(recordings);
  }

  async function prepare(recording: number) {
    const sections = request?.recording === recording ? request.sections : (await run(api.recording(recording)))?.sections;
    if (!sections) return;
    const next = await run(api.requestNarrator(book.id, { recording, wanted: sectionsFor(book, chapter, sections) }));
    if (!next) return;
    onChange(next);
    setFound(null);
  }

  return (
    <div>
      <p class="muted small">{s.intro}</p>
      {request && (
        <>
          <p><strong>{request.title}</strong>{request.readers.length > 0 && <span class="muted small"> {s.readBy(request.readers.slice(0, 3).join(", "))}</span>}</p>
          <p class={status === "failed" ? "notice problem" : "notice"} role="status">{s.status[status]}</p>
          {(status === "none" || status === "failed") && (
            <div class="actions">
              <button type="button" class="primary" disabled={busy} onClick={() => void prepare(request.recording)}>{s.prepare}</button>
            </div>
          )}
        </>
      )}
      {found === null ? (
        <div class="actions">
          <button type="button" class={request ? "link" : "primary"} disabled={busy} onClick={() => void search()}>{request ? s.other : s.find}</button>
        </div>
      ) : found.length === 0 ? (
        <p>{s.nothing}</p>
      ) : (
        <ul class="results">
          {found.map((r) => (
            <li key={r.id}>
              <span>
                <span class="book-title">{r.title}</span>
                <span class="muted small"> {s.length(r.seconds, r.sections)}</span>
              </span>
              <button type="button" disabled={busy} onClick={() => void prepare(r.id)}>{s.choose}</button>
            </li>
          ))}
        </ul>
      )}
      {busy && <p aria-busy="true" class="muted small">{s.working}</p>}
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
