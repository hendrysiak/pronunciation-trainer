import { describe, expect, it } from "vitest";
import { catalogueSearch } from "../src/reading/catalogue";

const file = { authors: [["Doyle, Arthur Conan", 1930]], books: [[1661, "The Adventures of Sherlock Holmes", [0]]] };

describe("catalogueSearch", () => {
  it("loads the list of books once, and again after a failure", async () => {
    const answers = [() => Promise.reject(new TypeError("offline")), async () => new Response("no", { status: 404 }), async () => Response.json(file)];
    let calls = 0;
    const search = catalogueSearch((() => answers[calls++]!()) as unknown as typeof fetch, "books.json");
    expect(await search("sherlock")).toBeNull();
    expect(await search("sherlock")).toBeNull();
    expect((await search("sherlock"))!.map((b) => b.gutenbergId)).toEqual([1661]);
    expect(await search("nothing")).toEqual([]);
    expect(calls).toBe(3);
  });
});
