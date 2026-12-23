import { describe, expect, it } from "vitest";
import testListJson from "../../content/test-list.json" with { type: "json" };
import { ContentError, loadTestList } from "../src/index";

const item = { number: 1, added: "2026-12-23", title: "Start", check: "Czy działa?" };

describe("loadTestList", () => {
  it("loads the shipped list", () => {
    expect(loadTestList(testListJson).length).toBeGreaterThan(0);
  });

  it("refuses a number used twice, e.g. after two pull requests took the same one", () => {
    expect(() => loadTestList({ items: [item, { ...item, title: "Words" }] })).toThrow(/items\[1\]\.number/);
  });

  it("lists every problem", () => {
    const load = () => loadTestList({ items: [{ ...item, added: "today", check: "", done: true }] });
    expect(load).toThrow(ContentError);
    expect(load).toThrow(/added[\s\S]*check|check[\s\S]*added/);
    expect(load).toThrow(/done: is not a known field/);
  });
});
