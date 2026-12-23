import type { TestItem } from "@pronunciation-trainer/core";
import { useState } from "preact/hooks";
import { day, strings } from "../strings";
import type { TestListState } from "./use-test-list";

/** What to try out after the latest changes, to tick off one by one. */
export function TestListView({ state, onBack }: { state: TestListState; onBack: () => void }) {
  const { items, done, left, unsaved, tick } = state;
  const t = strings.testList;
  // What is ticked now stays in its place until the list is opened again, so a slip is easy to undo.
  const [earlier] = useState(done);
  const open = items.filter((i) => !earlier.has(i.number));
  const finished = items.filter((i) => earlier.has(i.number));

  const list = (shown: readonly TestItem[]) => (
    <ul class="test-list" lang="pl">
      {shown.map((i) => (
        <li key={i.number}>
          <label>
            <input type="checkbox" checked={done.has(i.number)} onChange={(e) => tick(i.number, e.currentTarget.checked)} />
            <span>
              <span class="test-title">{i.number}. {i.title}</span>
              <span class="test-check small">{i.check}</span>
              <span class="test-check small muted" lang="en">{t.added(day(i.added))}</span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );

  return (
    <section class="card">
      <div class="diagnosis-head">
        <h2>{t.title}</h2>
        <button type="button" onClick={onBack}>{t.back}</button>
      </div>
      <p aria-live="polite">{left === 0 ? t.allDone : t.progress(items.length - left, items.length)}</p>
      <p class="muted small">{t.intro}</p>
      {unsaved && <p class="notice problem" role="alert">{t.unsaved}</p>}
      {open.length > 0 && list(open)}
      {finished.length > 0 && (
        <details class="rule">
          <summary>{t.finished(finished.length)}</summary>
          {list(finished)}
        </details>
      )}
    </section>
  );
}
