/** What Claude can do for a question: look something up, calculate with what it found, move the map. */
import type { BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { josa } from "es-hangul";
import { z } from "zod";

import type { MapCommand } from "../commands/mapCommand";
import { PROVINCE_CODE, type RegionCode } from "../geo/regions";
import { calculate, OPERATIONS } from "./lookups/calculate";
import { closedSchools, educationQuestion } from "./lookups/questions";
import { compareRegions, isYearly, regionYears, studentsByGrade } from "./lookups/regions";
import { findSchool, listSchools, SCHOOL_METRICS } from "./lookups/schools";
import { GRADE_NAMES, INDICATOR_NAMES, LEVEL_NAMES, MAP_INDICATOR_NAMES, mapIndicator, PROVINCE, QUESTION_NAMES, questionOf, REGION_NAMES, regionCode, YEARS } from "./lookups/words";
import { schoolsNamed } from "./names";
import { forClaude, forPanel, type Lookup } from "./table";
import type { AskEvent } from "./types";

/** What one answer is made with: the tables found so far, and a way to show things to the visitor at once. */
export interface Desk {
  tables: Map<string, Lookup>;
  emit: (event: AskEvent) => void;
}

const MOST_TABLES = 10;

const region = z.enum(REGION_NAMES), year = z.literal(YEARS), order = z.enum(["largest_first", "smallest_first"]);
const lookFor = region.optional().describe(`Only this 시군. Leave out for all of ${PROVINCE}.`);

function goTo({ show, region: place, compare_region: other, school: name, year: wanted }: { show?: string; region?: string; compare_region?: string; school?: string; year?: number }, { emit }: Desk): string {
  if (!show && !place && !name && !wanted) throw new Error("show, region, school, year 가운데 하나는 넣으세요.");
  const command: MapCommand = {}, says: string[] = [];
  let once = false;

  if (name) {
    const found = schoolsNamed(name), [school] = found;
    if (!school) throw new Error(`‘${name}’${josa.pick(name, "이라/라")}는 학교는 없습니다. find_school로 찾은 정식 이름을 넣으세요.`);
    if (found.length > 1) throw new Error(`‘${name}’${josa.pick(name, "은/는")} ${found.map((one, at) => (at < found.length - 1 ? josa(one.name, "와/과") : one.name)).join(" ")} 가운데 어느 곳인지 알 수 없습니다. 정식 이름을 넣으세요.`);
    command.school = school.school;
    says.push(school.name);
  } else if (place) {
    const code = regionCode(place);
    command.region = code === PROVINCE_CODE ? null : code as RegionCode;
    says.push(place);
  }
  if (other) {
    if (name || !place || [place, other].includes(PROVINCE) || other === place) throw new Error("compare_region은 region에 넣은 시군과 다른 시군이어야 합니다.");
    command.compareRegion = regionCode(other) as RegionCode;
    says.push(`${josa(other, "와/과")} 비교`);
  }
  if (show) {
    if (MAP_INDICATOR_NAMES.includes(show)) {
      const def = mapIndicator(show);
      command.indicator = def.id;
      once = !isYearly(def);
    } else {
      const { issue, metric } = questionOf(show);
      Object.assign(command, { issue: issue.id, issueMetric: metric });
      once = true;
    }
    says.push(show);
  }
  if (wanted && !once) {
    command.year = wanted;
    says.push(`${wanted}년`);
  }

  const where = says.join(", ");
  emit({ type: "map", command, says: where });
  return `지도에 ${josa(where, "을/를")} 보여 주었습니다.${wanted && once ? " 이 자료는 해마다 조사하지 않아 연도를 바꿀 수 없습니다." : ""}`;
}

const tool = <Shape extends z.ZodObject>(name: string, description: string, input: Shape, run: (given: z.output<Shape>, desk: Desk) => Lookup | string) => ({
  definition: { type: "custom", name, description, input_schema: z.toJSONSchema(input) as BetaTool.InputSchema } satisfies BetaTool,
  run: (given: unknown, desk: Desk) => run(input.parse(given), desk),
});

const TOOLS = [
  tool("compare_regions",
    `One indicator for ${PROVINCE} and its 14 시군, with ranks and shares, or with the change between two surveys. Use it for "which 시군", for ranks, and for the value of one 시군 next to the others.`,
    z.object({
      indicator: z.enum(INDICATOR_NAMES),
      year: year.optional().describe("The survey to show. Leave out for the newest."),
      since: year.optional().describe("An earlier survey to compare with. Adds the change since then."),
      only: z.enum([...LEVEL_NAMES, ...GRADE_NAMES]).optional().describe("Only one kind of school, or the pupils of one grade."),
      sort_by: z.enum(["value", "change", "change_rate"]).optional().describe("What to sort by. The changes need `since`."),
      order: order.optional().describe("A fall is a negative change, so smallest_first puts the largest fall first."),
    }), compareRegions),
  tool("region_years",
    `Every yearly survey from ${YEARS[0]} to ${YEARS[YEARS.length - 1]} of one or more indicators for one or more 시군, or for ${PROVINCE}. Use it for how something developed, and for several numbers about one place.`,
    z.object({ regions: z.array(region).min(1).max(4), indicators: z.array(z.enum(INDICATOR_NAMES)).min(1).max(6) }), regionYears),
  tool("list_schools",
    "Schools sorted by one of their numbers. Also says how many schools fit in all and how many pupils they have, so use it to count schools of some size.",
    z.object({
      metric: z.enum(SCHOOL_METRICS).describe(`학생 변화 and 학생 변화율 are measured from ${YEARS[0]}.`),
      order: order.describe("A fall is a negative change, so smallest_first puts the largest fall first."),
      limit: z.int().min(1).max(20).optional().describe("How many schools to list, 10 if left out."),
      at_least: z.number().optional(),
      at_most: z.number().optional(),
      region: lookFor,
      level: z.enum(LEVEL_NAMES).optional(),
      year: year.optional().describe("Leave out for the newest survey."),
    }), listSchools),
  tool("find_school",
    "One school by its name, short or in full: its five surveys, its rank among its peers, earlier names, whether it has closed. Gives the candidates when several schools fit.",
    z.object({ name: z.string().min(1).max(40), region: lookFor }), findSchool),
  tool("students_by_grade",
    `Pupils in each grade from 초1 to 고3 in every survey, for ${PROVINCE} or one 시군. There are no grades for a single school.`,
    z.object({ region: lookFor }), studentsByGrade),
  tool("education_question",
    "What the education questions of the map know and no indicator does: support centres, libraries, 특수학교, 사서교사, 전문상담교사, AI 중점학교, 인구감소지역. With a 시군 it names the places there, where the source does.",
    z.object({ about: z.enum(QUESTION_NAMES), region: lookFor }), educationQuestion),
  tool("closed_schools",
    `Two different lists. gone_since_first_survey: schools that closed after the survey of ${YEARS[0]}. property_list: the closed school sites that the 교육청 still owns, and how they are used.`,
    z.object({ kind: z.enum(["gone_since_first_survey", "property_list"]), region: lookFor }), closedSchools),
  tool("calculate",
    "Arithmetic with cells of earlier tables. Use it for every number that no table has yet: never work a number out yourself.",
    z.object({
      operation: z.enum(OPERATIONS).describe("sum: all cells added up. difference: first − second. times: first ÷ second, as a multiple. share: first as a percentage of second. change_rate: from second to first, in per cent. per: first divided by second, in the unit of the first. Of one row at two surveys, the later one always comes first."),
      cells: z.array(z.object({
        table: z.string().describe("Its number, such as t1."),
        row: z.string().describe("The first cell of the row, exactly as it is written."),
        column: z.string().describe("The heading, exactly as it is written."),
      })).min(2).max(14),
    }), ({ operation, cells }, { tables }) => calculate({ operation, cells }, tables)),
  tool("show_on_map",
    "Moves the visitor's map. Use it once for an answer that has a place or an indicator, together with the search or right after it.",
    z.object({
      show: z.enum([...MAP_INDICATOR_NAMES, ...QUESTION_NAMES]).optional().describe("What the map is coloured by."),
      region: region.optional().describe(`${PROVINCE} is the whole map.`),
      compare_region: region.optional().describe("A second 시군 to put next to `region`."),
      school: z.string().max(40).optional().describe("The full name of a school, as a table has it. It takes the place of `region`."),
      year: year.optional(),
    }), goTo),
];

export const DEFINITIONS = TOOLS.map(({ definition }) => definition);

/** Carries out one call. What went wrong is told to Claude, who can try again. */
export function carryOut(desk: Desk, name: string, input: unknown): { text: string; failed?: true } {
  const { tables, emit } = desk, chosen = TOOLS.find(({ definition }) => definition.name === name);
  if (!chosen) return { failed: true, text: `${josa(name, "이라/라")}는 도구는 없습니다.` };
  try {
    const result = chosen.run(input, desk);
    if (typeof result === "string") return { text: result };
    const written = JSON.stringify(result), before = [...tables].find(([, table]) => JSON.stringify(table) === written);
    if (before) return { text: `[${before[0]}] ${result.title}: 이미 찾은 표입니다.` };
    if (tables.size >= MOST_TABLES) throw new Error(`표가 이미 ${MOST_TABLES}개입니다. 지금까지 찾은 표로 답하세요.`);
    const id = `t${tables.size + 1}`;
    tables.set(id, result);
    emit({ type: "table", table: forPanel(id, result) });
    return { text: forClaude(id, result) };
  } catch (error) {
    return { failed: true, text: error instanceof z.ZodError ? z.prettifyError(error) : (error as Error).message };
  }
}
