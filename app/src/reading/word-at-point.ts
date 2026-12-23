import { wordAtOffset, type Span } from "@pronunciation-trainer/core";

/** How far beside a word a finger may land, in px. */
const TOLERANCE = 6;

/** The word under a tap, with the index of its paragraph (`data-paragraph`); null beside the text. */
export function wordAtPoint(x: number, y: number): { paragraph: number; word: Span } | null {
  const caret = caretAt(x, y);
  const p = (caret?.node instanceof Element ? caret.node : caret?.node.parentElement)?.closest<HTMLElement>("[data-paragraph]");
  if (!caret || !p) return null;
  const before = document.createRange();
  before.setStart(p, 0);
  before.setEnd(caret.node, caret.offset);
  const word = wordAtOffset(p.textContent ?? "", before.toString().length);
  if (!word) return null;
  // The caret goes to the nearest text, so a tap in the margin finds a word too.
  const near = [...rangeOf(p, word).getClientRects()].some((r) => x >= r.left - TOLERANCE && x <= r.right + TOLERANCE && y >= r.top - TOLERANCE && y <= r.bottom + TOLERANCE);
  return near ? { paragraph: Number(p.dataset.paragraph), word } : null;
}

function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  if (typeof document.caretPositionFromPoint === "function") {
    const caret = document.caretPositionFromPoint(x, y);
    return caret && { node: caret.offsetNode, offset: caret.offset };
  }
  // Safari before 26.
  const range = (document as unknown as { caretRangeFromPoint?: (x: number, y: number) => Range | null }).caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}

/** A stretch of a paragraph's text, which marks can cut into several nodes. */
function rangeOf(p: HTMLElement, { start, end }: Pick<Span, "start" | "end">): Range {
  const range = document.createRange();
  const nodes = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  let passed = 0;
  let started = false;
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (!started && start < passed + length) {
      range.setStart(node, start - passed);
      started = true;
    }
    if (started && end <= passed + length) {
      range.setEnd(node, end - passed);
      break;
    }
    passed += length;
  }
  return range;
}
