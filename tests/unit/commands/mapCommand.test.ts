import { describe, expect, it } from "vitest";

import { commandQuery, type CommandContext, type MapCommand, type MapState } from "@/lib/commands/mapCommand";

const JEONJU = "52110";
const GUNSAN = "52130";
const IKSAN = "52140";

const start: MapState = {
  q: "", schoolLevel: "all", indicator: "students_total", year: null, region: null, view: "schools",
  issue: null, issueMetric: null, compareRegion: null, issueLevel: "elem", zeroEntrants: "off", school: null, scene: "city", story: null,
};
const context: CommandContext = { latestYear: 2026, yearly: (id) => id !== "closed_schools" };
const at = (now: Partial<MapState>): MapState => ({ ...start, ...now });
const after = (command: MapCommand, now: Partial<MapState> = {}, more: Partial<CommandContext> = {}, analysis = false) =>
  ({ ...at(now), ...commandQuery(command, at(now), { ...context, ...more }, analysis) });

describe("commandQuery", () => {
  it("names only what changes, so that a command that changes nothing leaves no entry in the history", () => {
    expect(commandQuery({}, at({ q: "중앙", region: JEONJU }), context)).toEqual({});
    expect(commandQuery({ region: JEONJU, indicator: "students_total", year: 2026 }, at({ region: JEONJU }), context)).toEqual({});
    expect(commandQuery({ region: GUNSAN }, at({ region: JEONJU }), context)).toEqual({ region: GUNSAN });
  });

  it("puts an indicator in the place of an education question, with the filters that belonged to it", () => {
    expect(after({ indicator: "teachers_total" }, { issue: "special-education", issueMetric: "special-classes", view: "issues", q: "중앙", schoolLevel: "mid" }))
      .toEqual(at({ indicator: "teachers_total", view: "statistics" }));
    expect(after({ indicator: "teachers_total" }, { q: "중앙", schoolLevel: "mid", region: JEONJU }))
      .toEqual(at({ indicator: "teachers_total", q: "중앙", schoolLevel: "mid", region: JEONJU }));
  });

  it("opens the statistics when the analysis is wanted too, but never over a search", () => {
    expect(after({ indicator: "teachers_total" }, {}, {}, true).view).toBe("statistics");
    expect(after({ indicator: "teachers_total" }, { q: "중앙" }, {}, true).view).toBe("schools");
  });

  it("gives an education question a metric it has", () => {
    expect(after({ issue: "special-education", issueMetric: "libraries" }, { q: "중앙" }))
      .toEqual(at({ issue: "special-education", issueMetric: "special-classes", view: "issues" }));
    expect(after({ issue: "special-education", issueMetric: "special-students" }).issueMetric).toBe("special-students");
  });

  it("ends the story with anything that is not a part of it", () => {
    expect(after({ story: 2, region: JEONJU })).toEqual(at({ story: 2, region: JEONJU }));
    expect(after({ story: 3 }, { story: 2, region: JEONJU })).toEqual(at({ story: 3, region: JEONJU }));
    expect(after({ region: GUNSAN }, { story: 2, region: JEONJU })).toEqual(at({ region: GUNSAN }));
    expect(after({ region: JEONJU }, { story: 2, region: JEONJU })).toEqual(at({ region: JEONJU }));
  });

  it("can take away everything that hides or marks some of the schools", () => {
    expect(after({ indicator: "teachers_total", unfiltered: true }, { q: "중앙", schoolLevel: "mid", zeroEntrants: "on" })).toEqual(at({ indicator: "teachers_total" }));
  });

  it("never compares a 시군 with itself or with nothing", () => {
    expect(after({ region: GUNSAN }, { region: JEONJU, compareRegion: GUNSAN })).toEqual(at({ region: GUNSAN }));
    expect(after({ region: null }, { region: JEONJU, compareRegion: GUNSAN })).toEqual(at({}));
    expect(after({ region: JEONJU, compareRegion: GUNSAN })).toEqual(at({ region: JEONJU, compareRegion: GUNSAN }));
    expect(after({ compareRegion: GUNSAN })).toEqual(at({}));
  });

  it("closes the card of a school on the way to a 시군 or to the whole province", () => {
    expect(after({ region: GUNSAN }, { school: "g", region: GUNSAN })).toEqual(at({ region: GUNSAN }));
    expect(after({ region: null }, { school: "g" })).toEqual(at({}));
    expect(after({ indicator: "teachers_total" }, { school: "g" }).school).toBe("g");
  });

  it("writes the newest survey as no year at all", () => {
    expect(after({ year: 2026 }, { year: 2023 }).year).toBeNull();
    expect(after({ year: 2023 }).year).toBe(2023);
  });

  it("changes the scene of the address", () => {
    expect(after({ scene: "city" }, { scene: "flat" }).scene).toBe("city");
  });

  describe("a school stays on the map", () => {
    const school: NonNullable<CommandContext["school"]> =
      { name: "군산초등학교", level: "elem", regionCode: GUNSAN, inIssue: true, years: [2022, 2023, 2024, 2025, 2026] };
    const go = (now: Partial<MapState>, more: Partial<typeof school> = {}, command: MapCommand = {}) =>
      after({ school: "g", ...command }, now, { school: { ...school, ...more } });

    it("keeps filters that show it", () => {
      expect(go({ q: "군산", schoolLevel: "elem", region: GUNSAN })).toEqual(at({ q: "군산", schoolLevel: "elem", region: GUNSAN, school: "g" }));
      expect(go({})).toEqual(at({ school: "g" }));
    });

    it("drops the search and the level that hide it", () => {
      expect(go({ q: "전주" })).toEqual(at({ school: "g" }));
      expect(go({ schoolLevel: "mid" })).toEqual(at({ school: "g" }));
    });

    it("moves a chosen 시군 to its own", () => {
      expect(go({ region: JEONJU, compareRegion: GUNSAN })).toEqual(at({ region: GUNSAN, school: "g" }));
      expect(go({ region: JEONJU, compareRegion: IKSAN })).toEqual(at({ region: GUNSAN, compareRegion: IKSAN, school: "g" }));
      expect(go({}, {}, { region: JEONJU })).toEqual(at({ region: GUNSAN, school: "g" }));
    });

    it("leaves an education question it is not part of", () => {
      expect(go({ issue: "school-size", issueMetric: "school-size", view: "issues", issueLevel: "mid" }, { inIssue: false }))
        .toEqual(at({ issueLevel: "mid", school: "g", view: "schools" }));
      expect(go({ issue: "school-size", issueMetric: "school-size", view: "issues" }).issue).toBe("school-size");
    });

    it("goes to the nearest survey the school is in", () => {
      const closed = { years: [2022, 2023, 2024], inIssue: false };
      expect(go({}, closed)).toEqual(at({ school: "g", year: 2024 }));
      expect(go({ year: 2023 }, closed)).toEqual(at({ school: "g", year: 2023 }));
      expect(go({ year: 2022 }, { years: [2025, 2026] })).toEqual(at({ school: "g", year: 2025 }));
      expect(go({ year: 2025 }, { years: [2026] })).toEqual(at({ school: "g" }));
      // Asked for by name, a year wins: the card then says that the school is gone.
      expect(go({}, closed, { year: 2026 })).toEqual(at({ school: "g" }));
      // Nothing is known about the years of a school until the yearly file is here.
      expect(go({ year: 2023 }, { years: null })).toEqual(at({ school: "g", year: 2023 }));
    });

    it("shows a closed school with a metric that has a value for its years", () => {
      const closed = { years: [2022, 2023, 2024], inIssue: false };
      expect(go({ indicator: "closed_schools" }, closed)).toEqual(at({ school: "g", year: 2024 }));
      expect(go({ issue: "career", issueMetric: "career-regions", view: "issues" }, closed)).toEqual(at({ school: "g", year: 2024 }));
      expect(go({ indicator: "closed_schools" })).toEqual(at({ indicator: "closed_schools", school: "g" }));
    });

    it("ignores a school that nobody knows", () => {
      expect(after({ school: "nobody", region: JEONJU })).toEqual(at({ region: JEONJU }));
    });

    it("lets go of the school that is chosen", () => {
      expect(after({ school: null }, { school: "g", region: GUNSAN })).toEqual(at({ region: GUNSAN }));
    });
  });
});
