import { describe, expect, it } from "vitest";
import catalogueJson from "../../content/gutenberg-catalogue.v1.json";
import { gutenbergSearch, readGutenbergCatalogue } from "../src/index";

const file = readGutenbergCatalogue(catalogueJson)!;
const search = gutenbergSearch(file, new Date("2026-12-30"));
const titles = (query: string) => search(query).map((b) => b.title);

describe("searching Project Gutenberg", () => {
  it("finds Sherlock Holmes in titles first, then the books he appears in", () => {
    const found = titles("Sherlock Holmes");
    expect(found.slice(0, 3)).toEqual(["The Return of Sherlock Holmes", "The Memoirs of Sherlock Holmes", "The Adventures of Sherlock Holmes"]);
    expect(found).toEqual(expect.arrayContaining(["A Study in Scarlet", "The Hound of the Baskervilles", "The Valley of Fear"]));
    expect(search("sherlock holmes").find((b) => b.gutenbergId === 1661)).toEqual({ gutenbergId: 1661, title: "The Adventures of Sherlock Holmes", authors: ["Doyle, Arthur Conan"], euPublicDomain: true });
  });

  it("finds a book by its title, part of it, or its author, whatever the case, accents and word order", () => {
    expect(search("Pride and Prejudice")[0]!.gutenbergId).toBe(1342);
    expect(search("frankenstein")[0]!.gutenbergId).toBe(84);
    expect(search("alices adventures in wonder")[0]!.gutenbergId).toBe(11);
    expect(titles("Jane Austen")).toContain("Emma");
    expect(titles("bronte jane eyre")[0]).toContain("Jane Eyre");
  });

  it("finds nothing for nonsense or bare punctuation", () => {
    expect(search("qwertyuiop")).toEqual([]);
    expect(search("?!")).toEqual([]);
  });

  it("says which books are not free in the EU yet, and puts them after the others", () => {
    const small = gutenbergSearch({ authors: [["Old, Ann", 1900], ["New, Ben", 1960], ["Nobody", null]], books: [[1, "A Dog", [1]], [2, "A Dog", [0, 1]], [3, "A Dog", [2]], [4, "A Dog", [0]], [5, "A Dog", []]] }, new Date("2026-12-30"));
    expect(small("dog").map((b) => [b.gutenbergId, b.euPublicDomain])).toEqual([[4, true], [1, false], [2, false], [3, false], [5, false]]);
  });

  it("refuses a file that is something else", () => {
    expect(readGutenbergCatalogue({ books: [] })).toBeNull();
    expect(readGutenbergCatalogue("<html>")).toBeNull();
  });
});
