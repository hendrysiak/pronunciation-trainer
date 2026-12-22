import type { RangeItem } from "@pronunciation-trainer/core";
import type { ModelVoice } from "../practice/model-voice";
import { strings } from "../strings";

/** What a Focus Item means, when it fits, and examples to listen to. */
export function FocusItemInfo({ item, voice, disabled = false }: { item: RangeItem; voice: ModelVoice; disabled?: boolean }) {
  const p = strings.practice;
  return (
    <>
      <p lang="pl">{item.explanation}</p>
      <p class="small" lang="pl">
        <span class="badge" lang="en">{strings.focus.registers[item.register]}</span> {item.registerNote}
      </p>
      <ul class="focus-examples">
        {item.examples.map((example) => (
          <li key={example}>
            <span lang="en">{example}</span>
            <span class="replay small">
              <button type="button" class="link" disabled={disabled} aria-label={p.listenLabel(example)} onClick={() => void voice.play(example, false)}>▶ {p.listen}</button>
              <button type="button" class="link" disabled={disabled} aria-label={p.slowLabel(example)} onClick={() => void voice.play(example, true)}>🐢 {p.slow}</button>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
