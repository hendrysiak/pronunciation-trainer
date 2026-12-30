#!/usr/bin/env node
// Turns Project Gutenberg's own catalogue into the list of English books the app
// searches. Run every month by .github/workflows/gutenberg-catalogue.yml:
//
//   curl -sSfLo /tmp/pg_catalog.csv https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv
//   node scripts/build-gutenberg-catalogue.mjs /tmp/pg_catalog.csv gutenberg-catalogue.v1.json

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const SOURCE = "https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv";
const COLUMNS = ["Text#", "Type", "Title", "Language", "Authors", "Subjects"];
const MAX_TITLE = 140;
/** The catalogue had 63,000 English texts in 2026: far fewer means a broken download. */
const MIN_BOOKS = 50_000;

/** Rows of a CSV text as objects. */
function* csvRows(text) {
  let row = [];
  let head = null;
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    row.push(quoted === undefined ? plain : quoted.replaceAll('""', '"'));
    if (end === ",") continue;
    if (!head) {
      head = row;
      if (!COLUMNS.every((c) => head.includes(c))) throw new Error(`Not the catalogue: ${head.join(",").slice(0, 200)}`);
    } else if (row.length === head.length) yield Object.fromEntries(head.map((k, i) => [k, row[i]]));
    else if (row.length > 1) throw new Error(`Bad row: ${row.join(",").slice(0, 100)}`);
    row = [];
  }
}

/** `Doyle, Arthur Conan, 1859-1930 [Illustrator]`: name, year of death (negative BCE, null if unknown) and role. */
export function parseAuthor(text) {
  const [, rest, role] = /^(.*?)(?: \[([^\]]*)\])?$/.exec(text.trim());
  const dated = /^(.+?), (?:active .*|(?:\d+\??(?: BCE)?)?-(?:(\d+)\??( BCE)?)?)$/.exec(rest);
  return { name: dated ? dated[1] : rest, death: dated?.[2] ? Number(dated[2]) * (dated[3] ? -1 : 1) : null, role: role ?? null };
}

export function buildCatalogue(csv) {
  const authors = [];
  const authorAt = new Map();
  const position = ({ name, death }) => {
    const key = `${name}\n${death}`;
    if (!authorAt.has(key)) authorAt.set(key, authors.push([name, death]) - 1);
    return authorAt.get(key);
  };
  // Later editions of the same book are left out.
  const seen = new Set();
  const books = [...csvRows(csv)]
    .filter((r) => r.Type === "Text" && r.Language === "en" && r.Title.trim() !== "")
    .map((r) => ({ ...r, id: Number(r["Text#"]) }))
    .sort((a, b) => a.id - b.id)
    .flatMap((r) => {
      const title = r.Title.trim().replace(/\s*[\r\n]+\s*/g, ": ").replace(/\s+/g, " ");
      // Translators, editors and illustrators count only where no author is named.
      const people = r.Authors.split("; ").filter((a) => a.trim() !== "").map(parseAuthor);
      const writers = people.some((p) => p.role === null) ? people.filter((p) => p.role === null) : people;
      const key = `${title.toLowerCase()}\n${writers.map((w) => w.name).join("\n")}`;
      if (seen.has(key)) return [];
      seen.add(key);
      const cut = title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE).replace(/\s+\S*$/, "")}…` : title;
      // "Holmes, Sherlock (Fictitious character) -- Fiction": finds the books that do not name their hero in the title.
      const heroes = [...new Set(r.Subjects.split("; ").flatMap((s) => /^(.+?) \(Fictitious character/.exec(s)?.[1] ?? []))];
      const book = [r.id, cut, [...new Set(writers.map(position))]];
      return [heroes.length > 0 ? [...book, heroes.join("; ")] : book];
    });
  return { authors, books };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [from, to] = process.argv.slice(2);
  if (!from || !to) throw new Error("Usage: node scripts/build-gutenberg-catalogue.mjs <pg_catalog.csv> <output.json>");
  const { authors, books } = buildCatalogue(readFileSync(from, "utf8"));
  if (books.length < MIN_BOOKS) throw new Error(`Only ${books.length} books: the catalogue looks incomplete`);
  const lines = (rows) => `[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]`;
  writeFileSync(to, `{\n"version": 1,\n"source": ${JSON.stringify(SOURCE)},\n"authors": ${lines(authors)},\n"books": ${lines(books)}\n}\n`);
  console.log(`${books.length} books by ${authors.length} authors`);
}
