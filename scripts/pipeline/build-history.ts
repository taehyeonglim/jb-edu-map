/**
 * Builds public/data/school-history.json (one line per school) and
 * public/data/grades.json (시군 and province totals only) from every
 * data/interim/kess-<year>.json. See lib/history.ts for the joining rules
 * and school-lineage.ts for the reviewed links they check.
 */
import { readdirSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";

import type { SchoolsFile } from "../../src/lib/schools/types";
import { buildGrades, buildHistory, type Survey } from "./lib/history";
import * as lineage from "./school-lineage";

const ROOT = path.resolve(import.meta.dirname, "../..");
const INTERIM_DIR = path.join(ROOT, "data/interim");
const PUBLIC_DATA_DIR = path.join(ROOT, "public/data");

/** The file's own fields on the first line, then one line per entry of `lists`, so a data refresh reads as a diff. */
function linePerEntry(head: object, lists: Record<string, Record<string, unknown> | readonly unknown[]>): string {
  const blocks = Object.entries(lists).map(([key, list]) =>
    Array.isArray(list)
      ? `"${key}":[\n${list.map((item) => JSON.stringify(item)).join(",\n")}\n]`
      : `"${key}":{\n${Object.entries(list).map(([id, item]) => `${JSON.stringify(id)}:${JSON.stringify(item)}`).join(",\n")}\n}`,
  );
  return `${JSON.stringify(head).slice(0, -1)},\n${blocks.join(",\n")}}\n`;
}

async function main(): Promise<void> {
  const read = <T>(file: string) => JSON.parse(readFileSync(file, "utf8")) as T;
  const surveys = readdirSync(INTERIM_DIR)
    .filter((file) => /^kess-\d{4}\.json$/.test(file))
    .map((file) => read<Survey>(path.join(INTERIM_DIR, file)));
  const { schools } = read<SchoolsFile>(path.join(PUBLIC_DATA_DIR, "schools.json"));

  const { schools: histories, closed, ...head } = buildHistory(surveys, schools, lineage);
  await writeFile(path.join(PUBLIC_DATA_DIR, "school-history.json"), linePerEntry(head, { schools: histories, closed }));
  const { regions, specialSchools, ...gradesHead } = buildGrades(surveys);
  await writeFile(path.join(PUBLIC_DATA_DIR, "grades.json"), linePerEntry(gradesHead, { regions, specialSchools }));
  console.log(
    `[build-history] ${head.years.join(", ")}: ${Object.keys(histories).length} open schools, ${closed.length} closed, ` +
      `${lineage.renames.length} renames, ${lineage.formerSites.length} former sites`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
