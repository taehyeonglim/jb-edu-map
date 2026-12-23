/** What the panel of 지도에게 묻기 and its server say to each other. Types only: the data, zod and the SDK stay on the server. */
import type { MapCommand } from "../commands/mapCommand";

/** Whose numbers a row holds, as a command for the map. A region of null is the whole province. */
export type Place = { region: string | null } | { school: string };

/** One result of the search in the data. Every cell reads as it is shown, with its unit. */
export interface AskTable {
  id: string;
  title: string;
  /** What the rows are: "시군", "학교", "학년". */
  rowTitle: string;
  columns: string[];
  /** Where all of its rows are about one place. */
  place?: Place;
  rows: { name: string; place?: Place; cells: (string | null)[] }[];
  notes: string[];
  source: { name: string; url: string; date: string };
}

/** Where a number of the answer stands: a cell of a table, or one of the notes below it. */
export type Spot = { table: string } & ({ row: number; column: number } | { note: number });
export interface AnswerPart {
  text: string;
  spot?: Spot;
}

/** Why there is no answer. */
export type AskFailure = "unproven" | "refused" | "busy" | "limit" | "late" | "broken";

export type AskEvent =
  /** Something is about to take a while: choosing what to look up, reading it and writing, writing once more after the check. */
  | { type: "stage"; stage: "choosing" | "writing" | "rewriting" }
  | { type: "table"; table: AskTable }
  | { type: "map"; command: MapCommand; says: string }
  /** The sentences, only after every number in them has been found in a table. */
  | { type: "answer"; parts: AnswerPart[] }
  | { type: "failed"; why: AskFailure };

export interface AskRequest {
  question: string;
  /** Earlier questions with their answers, oldest first. */
  earlier: { question: string; answer: string }[];
  /** What the map shows while the question is asked. */
  map: { showing: string; region: string | null; school: string | null; year: number };
}
