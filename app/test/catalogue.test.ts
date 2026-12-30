import { describe, expect, it } from "vitest";
import { catalogueSearch } from "../src/reading/catalogue";
// @ts-expect-error A plain script without types.
import { buildCatalogue, parseAuthor } from "../../scripts/build-gutenberg-catalogue.mjs";

const list = (id: number) => ({ authors: [["Doyle, Arthur Conan", 1930]], books: [[id, "The Adventures of Sherlock Holmes", [0]]] });
const sources = [{ url: "fresh.json", waitMs: 1000 }, { url: "bundled.json", waitMs: 1000 }];

function setup(answers: Record<string, () => Promise<Response>>) {
  const asked: string[] = [];
  const search = catalogueSearch((async (url: string) => (asked.push(url), answers[url]!())) as unknown as typeof fetch, sources);
  return { asked, ids: async (query: string) => (await search(query))?.map((b) => b.gutenbergId) };
}

describe("catalogueSearch", () => {
  it("loads the fresh list once", async () => {
    const { asked, ids } = setup({ "fresh.json": async () => Response.json(list(1)) });
    expect(await ids("sherlock")).toEqual([1]);
    expect(await ids("nothing")).toEqual([]);
    expect(asked).toEqual(["fresh.json"]);
  });

  it("uses the list released with the app when the fresh one is missing, broken or out of reach", async () => {
    for (const fresh of [async () => new Response("", { status: 404 }), async () => new Response("{ half"), async () => Response.json({}), async () => Promise.reject(new TypeError("offline"))]) {
      expect(await setup({ "fresh.json": fresh, "bundled.json": async () => Response.json(list(2)) }).ids("sherlock")).toEqual([2]);
    }
  });

  it("tries again after neither could be loaded", async () => {
    let online = false;
    const { ids } = setup({ "fresh.json": async () => new Response("", { status: 404 }), "bundled.json": async () => (online ? Response.json(list(2)) : Promise.reject(new TypeError("offline"))) });
    expect(await ids("sherlock")).toBeUndefined();
    online = true;
    expect(await ids("sherlock")).toEqual([2]);
  });
});

describe("building the list from Project Gutenberg's catalogue", () => {
  const head = "Text#,Type,Issued,Title,Language,Authors,Subjects,LoCC,Bookshelves";

  it("reads names, years of death and roles", () => {
    expect([
      "Doyle, Arthur Conan, 1859-1930", "Newell, Peter, 1862-1924 [Illustrator]", "Plato, 428? BCE-348? BCE", "Lee, Ann, 1950-", "Smith, J., -1890", "Homer, active 8th century BCE", "Various",
    ].map((a) => Object.values(parseAuthor(a)))).toEqual([
      ["Doyle, Arthur Conan", 1930, null], ["Newell, Peter", 1924, "Illustrator"], ["Plato", -348, null], ["Lee, Ann", null, null], ["Smith, J.", 1890, null], ["Homer", null, null], ["Various", null, null],
    ]);
  });

  it("keeps English texts once, with their writers and heroes", () => {
    const csv = [
      head,
      '9551,Sound,2005-12-01,A Study in Scarlet,en,"Doyle, Arthur Conan, 1859-1930",,PR,',
      '4000,Text,2005-12-01,A Study in Scarlet,en,"Doyle, Arthur Conan, 1859-1930",,PR,',
      '244,Text,1995-04-01,A Study in Scarlet,en,"Doyle, Arthur Conan, 1859-1930; Hutchinson, George, 1852-1942 [Illustrator]","Holmes, Sherlock (Fictitious character) -- Fiction; Detective stories",PR,',
      '5,Text,2000-01-01,"Tales\r\nTold ""Twice""",en,"Lee, Ann, 1850-1900 [Editor]",,PR,',
      '6,Text,2000-01-01,Contes,fr,"X, 1850-1900",,PQ,',
    ].join("\r\n");
    expect(buildCatalogue(csv)).toEqual({
      authors: [["Lee, Ann", 1900], ["Doyle, Arthur Conan", 1930]],
      books: [[5, 'Tales: Told "Twice"', [0]], [244, "A Study in Scarlet", [1], "Holmes, Sherlock"]],
    });
  });

  it("refuses something that is not the catalogue", () => {
    expect(() => buildCatalogue("<html>\n</html>")).toThrow("Not the catalogue");
  });
});
