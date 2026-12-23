import { GAP } from "@pronunciation-trainer/core";
import { strings } from "../strings";

/** A sentence with its gap, if it has one, drawn as a line. */
export function GapSentence({ prompt }: { prompt: string }) {
  const [before, after] = prompt.split(GAP);
  return (
    <p class="sentence" lang="en" aria-live="polite">
      {before}
      {after !== undefined && <span class="gap" role="img" aria-label={strings.grammar.check.gap} />}
      {after}
    </p>
  );
}

/** `id` tells questions apart, so the last tapped button does not stay focused on the next one. */
export function Options({ id, options, answer }: { id: string; options: readonly string[]; answer: (option: string) => void }) {
  return (
    <div class="options" lang="en">
      {options.map((o) => (
        <button key={`${id} ${o}`} type="button" onClick={() => answer(o)}>{o === "—" ? strings.grammar.check.noWord : o}</button>
      ))}
    </div>
  );
}
