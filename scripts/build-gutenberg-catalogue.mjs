#!/usr/bin/env node
// Writes content/gutenberg-catalogue.v1.json: the English books of Project
// Gutenberg with their authors, so the app searches them itself. The source is
// the catalogue as the R package gutenbergr reads it, published as CSV files:
//
//   base=https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2025/2025-06-03
//   mkdir -p /tmp/gutenberg && cd /tmp/gutenberg
//   for f in metadata authors subjects; do curl -sSfLO $base/gutenberg_$f.csv; done
//   node scripts/build-gutenberg-catalogue.mjs /tmp/gutenberg

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = "https://github.com/rfordatascience/tidytuesday/tree/main/data/2025/2025-06-03 (gutenbergr)";
const MAX_TITLE = 140;

/** Rows of a CSV file as objects; `NA` becomes null. */
function* readCsv(path) {
  const text = readFileSync(path, "utf8");
  let row = [];
  let head = null;
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    const value = quoted === undefined ? plain : quoted.replaceAll('""', '"');
    row.push(value === "NA" ? null : value);
    if (end === ",") continue;
    if (!head) head = row;
    else if (row.length === head.length) yield Object.fromEntries(head.map((k, i) => [k, row[i]]));
    else if (row.length > 1) throw new Error(`Bad row in ${path}: ${row.join(",").slice(0, 100)}`);
    row = [];
  }
}

const dir = process.argv[2];
if (!dir) throw new Error("Usage: node scripts/build-gutenberg-catalogue.mjs <folder with the CSV files>");

const deaths = new Map();
for (const a of readCsv(join(dir, "gutenberg_authors.csv"))) deaths.set(a.gutenberg_author_id, a.deathdate === null ? null : Number(a.deathdate));

// "Holmes, Sherlock (Fictitious character) -- Fiction": finds the books that do not name their hero in the title.
const heroes = new Map();
for (const { gutenberg_id: id, subject } of readCsv(join(dir, "gutenberg_subjects.csv"))) {
  const hero = /^(.+?) \(Fictitious character/.exec(subject ?? "")?.[1];
  if (hero) heroes.set(id, (heroes.get(id) ?? new Set()).add(hero));
}

const authors = [];
const authorAt = new Map();
const byId = new Map();
for (const m of readCsv(join(dir, "gutenberg_metadata.csv"))) {
  if (m.title === null || m.language !== "en" || m.has_text !== "TRUE" || m.rights !== "Public domain in the USA.") continue;
  const book = byId.get(m.gutenberg_id) ?? { id: Number(m.gutenberg_id), title: m.title.replace(/\s*\r?\n\s*/g, ": ").replace(/\s+/g, " ").trim(), authors: [] };
  byId.set(m.gutenberg_id, book);
  if (m.author === null) continue;
  if (!authorAt.has(m.gutenberg_author_id)) authorAt.set(m.gutenberg_author_id, authors.push([m.author, deaths.get(m.gutenberg_author_id) ?? null]) - 1);
  const author = authorAt.get(m.gutenberg_author_id);
  if (!book.authors.includes(author)) book.authors.push(author);
}

// Later editions and audio readings of the same book are left out.
const seen = new Set();
const books = [...byId.values()]
  .sort((a, b) => a.id - b.id)
  .filter((b) => {
    const key = `${b.title.toLowerCase()}\n${b.authors.join()}`;
    return !seen.has(key) && seen.add(key);
  })
  .map(({ id, title, authors }) => {
    const cut = title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE).replace(/\s+\S*$/, "")}…` : title;
    const hero = heroes.get(String(id));
    return hero ? [id, cut, authors, [...hero].join("; ")] : [id, cut, authors];
  });

const lines = (rows) => `[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]`;
const out = fileURLToPath(new URL("../content/gutenberg-catalogue.v1.json", import.meta.url));
writeFileSync(out, `{\n"version": 1,\n"source": ${JSON.stringify(SOURCE)},\n"authors": ${lines(authors)},\n"books": ${lines(books)}\n}\n`);
console.log(`${books.length} books by ${authors.length} authors`);
