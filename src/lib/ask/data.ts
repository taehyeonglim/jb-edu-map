/** Everything the map knows, in the shape the browser loads it, for the server that answers questions about it. */
import closedSchoolsFile from "../../../public/data/closed-schools.json";
import questionsFile from "../../../public/data/education-issues.json";
import schoolsFile from "../../../public/data/schools.json";
import type { ClosedSchoolsFile } from "../closedSchools/types";
import type { DataBundle } from "../data/types";
import type { IndicatorFile, SeriesFile } from "../indicators/types";
import type { EducationIssuesFile } from "../issues/types";
import type { SchoolsFile } from "../schools/types";
import { MANIFEST } from "../sheet/data";

export { GRADES, HISTORY } from "../sheet/data";

const byId = <File extends { id: string }>(files: Record<string, unknown>): Record<string, File> => Object.fromEntries((Object.values(files) as File[]).map((file) => [file.id, file]));
const NOWHERE = { type: "FeatureCollection", features: [] } as const;

export const BUNDLE: DataBundle = {
  // Borders are for drawing.
  regions: { ...NOWHERE, features: [] }, neighbors: { ...NOWHERE, features: [] }, charset: "",
  manifest: MANIFEST,
  schools: schoolsFile as unknown as SchoolsFile,
  closedSchools: closedSchoolsFile as unknown as ClosedSchoolsFile,
  indicators: byId<IndicatorFile>(import.meta.glob("../../../public/data/indicators/*.json", { eager: true, import: "default" })),
  series: byId<SeriesFile>(import.meta.glob("../../../public/data/series/*.json", { eager: true, import: "default" })),
};
export const QUESTIONS = questionsFile as unknown as EducationIssuesFile;
