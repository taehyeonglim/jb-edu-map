/** The result of a search in the data: written out for people and for Claude, with what `calculate` and the check of the answer need to know about every number. */
import { PROVINCE_CODE, isRegionCode } from "../geo/regions";
import type { AskTable, Place } from "./types";

export type Order = "largest_first" | "smallest_first";

export interface Cell {
  text: string;
  /** Not rounded. Absent where the cell holds words. */
  value?: number;
  /** A number of people or things, which can be added up. */
  counts?: true;
}

export interface Column {
  name: string;
  /** The surveys its numbers are from. */
  years: number[];
  /** Measured against the whole province, and so about that as well. */
  ofProvince?: true;
  /** What changed between its years. */
  change?: true;
}

export interface Row {
  name: string;
  /** Whose numbers these are: 시군 codes, ids of schools, grades such as 초1, kinds of schools such as 초등학교. */
  about: string[];
  /** For a difference: those who have more, and those who have less. */
  over?: [more: string[], less: string[]];
  /** The surveys, where they are not those of the columns. */
  years?: number[];
  cells: (Cell | null)[];
}

export interface Lookup {
  title: string;
  rowTitle: string;
  columns: Column[];
  rows: Row[];
  notes: string[];
  source: AskTable["source"];
  /** Whose table it is, for what is said below it: the province, a 시군, a school. */
  scope: string[];
  /** Its rows, the province aside, can be counted from either end: all there are stand in it. Or only the first of them do, sorted by one column. */
  ranked?: "all" | { by: number; order: Order };
  /** For Claude alone: what to do with it. */
  hint?: string;
}

function placeOf(about: string[]): Place | undefined {
  // The map has no place for 초1 or 초등학교, only for whose they are.
  const [key, ...more] = about.filter((one) => !/^[가-힣]/.test(one));
  return !key || more.length ? undefined : key === PROVINCE_CODE ? { region: null } : isRegionCode(key) ? { region: key } : { school: key };
}

export function forPanel(id: string, { title, rowTitle, columns, rows, notes, source }: Lookup): AskTable {
  const places = rows.map(({ about }) => placeOf(about));
  // A table that is about one place has it once, on its title.
  const one = rows.length > 1 && places.every((place) => place && JSON.stringify(place) === JSON.stringify(places[0])) ? places[0] : undefined;
  return {
    id, title, rowTitle, notes, source, ...(one && { place: one }),
    columns: columns.map(({ name }) => name),
    rows: rows.map(({ name, cells }, index) => ({ name, ...(!one && places[index] && { place: places[index] }), cells: cells.map((cell) => cell?.text ?? null) })),
  };
}

export const forClaude = (id: string, { title, rowTitle, columns, rows, notes, source, hint }: Lookup) => [
  `[${id}] ${title}`,
  [rowTitle, ...columns.map(({ name }) => name)].join("\t"),
  ...rows.map(({ name, cells }) => [name, ...cells.map((cell) => cell?.text ?? "")].join("\t")),
  ...notes.map((note) => `* ${note}`),
  `출처: ${source.name}, ${source.date}`,
  ...(hint ? [`(${hint})`] : []),
].join("\n");
