/**
 * The published data as the server reads it, built into the code of the pages.
 * For pages only: in the browser the app loads the same files as it needs them.
 */
import gradesFile from "../../../public/data/grades.json";
import manifestFile from "../../../public/data/manifest.json";
import historyFile from "../../../public/data/school-history.json";
import schoolsFile from "../../../public/data/schools.json";
import classes from "../../../public/data/series/classes_total.json";
import schoolCount from "../../../public/data/series/schools_total.json";
import smallSchools from "../../../public/data/series/small_schools.json";
import perClass from "../../../public/data/series/students_per_class.json";
import perTeacher from "../../../public/data/series/students_per_teacher.json";
import students from "../../../public/data/series/students_total.json";
import teachers from "../../../public/data/series/teachers_total.json";
import withoutEntrants from "../../../public/data/series/zero_entrant_schools.json";
import worldFile from "../../../public/world/world.json";
import type { GradesFile, SchoolHistoryFile } from "../history/types";
import type { Manifest, SeriesFile } from "../indicators/types";
import type { SchoolsFile } from "../schools/types";

const { schools, source } = schoolsFile as unknown as SchoolsFile;
export const SCHOOLS = schools, PLACES = source.location;
export const HISTORY = historyFile as unknown as SchoolHistoryFile;
export const GRADES = gradesFile as unknown as GradesFile;
export const MANIFEST = manifestFile as unknown as Manifest;
export const SERIES = { students, schoolCount, classes, perClass, teachers, perTeacher, smallSchools, withoutEntrants } satisfies Record<string, SeriesFile>;
/** The borders that the city scene draws, as whole numbers around `origin`. */
export const BORDERS = worldFile as { origin: number[]; scale: number; tops: { code: string; v: number[]; rings: number[] }[]; labels: Record<string, number[]> };
