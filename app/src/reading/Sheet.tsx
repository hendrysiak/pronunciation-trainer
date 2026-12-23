import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { strings } from "../strings";

/** A panel over the lower part of the screen, so the place in the book stays in sight. */
export function Sheet({ title, close, tall = false, children }: { title: string; close: () => void; /** For an exercise: it needs the room. */ tall?: boolean; children: ComponentChildren }) {
  const panel = useRef<HTMLElement>(null);
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const before = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && latest.current();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);
  return (
    <section class={`sheet ${tall ? "tall" : ""}`} role="dialog" aria-label={title} tabIndex={-1} ref={panel}>
      <div class="sheet-head">
        <h2>{title}</h2>
        <button type="button" onClick={close}>{strings.reading.close}</button>
      </div>
      {children}
    </section>
  );
}
