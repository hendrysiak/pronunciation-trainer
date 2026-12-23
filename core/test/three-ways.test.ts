import { describe, expect, it } from "vitest";
import { loadSituations, parseVersions, readToneComments } from "../src/index";
import situationsJson from "../../content/three-ways.v1.json" with { type: "json" };

const situations = loadSituations(situationsJson);
const versions = { friend: "Hey, I'm late", colleague: "I'm running late", client: "I'm sorry, I'll be late" };

describe("parseVersions", () => {
  it("reads the situation and all three versions", () => {
    const read = parseVersions({ situation: "running-late", versions }, situations);
    expect(read.situation.id).toBe("running-late");
    expect(read.versions).toEqual(versions);
  });
  it.each([
    [{ situation: "nope", versions }],
    [{ situation: "running-late", versions: { ...versions, client: " " } }],
    [{ situation: "running-late", versions: { friend: "a", colleague: "b" } }],
    [{ situation: "running-late", versions: { ...versions, boss: "x" } }],
    [{ situation: "running-late", versions: { ...versions, friend: "x".repeat(801) } }],
  ])("refuses %#", (body) => {
    expect(() => parseVersions(body, situations)).toThrow();
  });
});

describe("readToneComments", () => {
  const comment = (audience: string, over: object = {}) => ({ audience, tone: "fits", comment: "Brzmi naturalnie.", natural: "I'm running late.", ...over });
  const three = [comment("client"), comment("friend"), comment("colleague")];

  it("puts the comments in order and keeps nothing but tone, comment and version", () => {
    const read = readToneComments({ versions: [{ ...three[0], score: 80 }, three[1], three[2]] })!;
    expect(read.map((c) => c.audience)).toEqual(["friend", "colleague", "client"]);
    expect(Object.keys(read[2]!).sort()).toEqual(["audience", "comment", "natural", "tone"]);
  });
  it.each([
    ["one is missing", three.slice(1)],
    ["one comes twice", [three[0], three[0], three[1]]],
    ["a tone is unknown", [comment("client", { tone: "great" }), three[1], three[2]]],
    ["a comment is empty", [comment("client", { comment: "" }), three[1], three[2]]],
    ["a version is missing", [comment("client", { natural: null }), three[1], three[2]]],
  ])("is null when %s", (_, list) => {
    expect(readToneComments({ versions: list })).toBeNull();
  });
});
