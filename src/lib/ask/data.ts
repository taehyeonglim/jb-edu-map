/** Everything the map knows, in the shape the browser loads it, for the server that answers questions about it. */
import closedSchoolsFile from "../../../public/data/closed-schools.json";
import questionsFile from "../../../public/data/education-issues.json";
import schoolsFile from "../../../public/data/schools.json";

// One by one: the bundler of Next finds nothing with a pattern that leads out of src/.
import classesTotal from "../../../public/data/indicators/classes_total.json";
import classroomsPerSchool from "../../../public/data/indicators/classrooms_per_school.json";
import closedSchools from "../../../public/data/indicators/closed_schools.json";
import closedSchoolsRecent from "../../../public/data/indicators/closed_schools_recent.json";
import closedSchoolsUnused from "../../../public/data/indicators/closed_schools_unused.json";
import ruralSchoolShare from "../../../public/data/indicators/rural_school_share.json";
import schoolsTotal from "../../../public/data/indicators/schools_total.json";
import siteAreaPerStudent from "../../../public/data/indicators/site_area_per_student.json";
import smallSchoolShare from "../../../public/data/indicators/small_school_share.json";
import smallSchools from "../../../public/data/indicators/small_schools.json";
import specialClasses from "../../../public/data/indicators/special_classes.json";
import specialStudents from "../../../public/data/indicators/special_students.json";
import studentsChange5y from "../../../public/data/indicators/students_change_5y.json";
import studentsPerClass from "../../../public/data/indicators/students_per_class.json";
import studentsPerTeacher from "../../../public/data/indicators/students_per_teacher.json";
import studentsTotal from "../../../public/data/indicators/students_total.json";
import teachersTotal from "../../../public/data/indicators/teachers_total.json";
import zeroEntrantSchools from "../../../public/data/indicators/zero_entrant_schools.json";

import classesTotalSeries from "../../../public/data/series/classes_total.json";
import classroomsPerSchoolSeries from "../../../public/data/series/classrooms_per_school.json";
import ruralSchoolShareSeries from "../../../public/data/series/rural_school_share.json";
import schoolsTotalSeries from "../../../public/data/series/schools_total.json";
import siteAreaPerStudentSeries from "../../../public/data/series/site_area_per_student.json";
import smallSchoolShareSeries from "../../../public/data/series/small_school_share.json";
import smallSchoolsSeries from "../../../public/data/series/small_schools.json";
import specialClassesSeries from "../../../public/data/series/special_classes.json";
import specialStudentsSeries from "../../../public/data/series/special_students.json";
import studentsPerClassSeries from "../../../public/data/series/students_per_class.json";
import studentsPerTeacherSeries from "../../../public/data/series/students_per_teacher.json";
import studentsTotalSeries from "../../../public/data/series/students_total.json";
import teachersTotalSeries from "../../../public/data/series/teachers_total.json";
import zeroEntrantSchoolsSeries from "../../../public/data/series/zero_entrant_schools.json";

import type { ClosedSchoolsFile } from "../closedSchools/types";
import type { DataBundle } from "../data/types";
import type { IndicatorFile, SeriesFile } from "../indicators/types";
import type { EducationIssuesFile } from "../issues/types";
import type { SchoolsFile } from "../schools/types";
import { MANIFEST } from "../sheet/data";

export { GRADES, HISTORY } from "../sheet/data";

const byId = <File extends { id: string }>(files: unknown[]): Record<string, File> => Object.fromEntries((files as File[]).map((file) => [file.id, file]));
const NOWHERE = { type: "FeatureCollection", features: [] } as const;

export const BUNDLE: DataBundle = {
  // Borders are for drawing.
  regions: { ...NOWHERE, features: [] }, neighbors: { ...NOWHERE, features: [] }, charset: "",
  manifest: MANIFEST,
  schools: schoolsFile as unknown as SchoolsFile,
  closedSchools: closedSchoolsFile as unknown as ClosedSchoolsFile,
  indicators: byId<IndicatorFile>([
    classesTotal, classroomsPerSchool, closedSchools, closedSchoolsRecent, closedSchoolsUnused, ruralSchoolShare, schoolsTotal, siteAreaPerStudent,
    smallSchoolShare, smallSchools, specialClasses, specialStudents, studentsChange5y, studentsPerClass, studentsPerTeacher, studentsTotal,
    teachersTotal, zeroEntrantSchools,
  ]),
  series: byId<SeriesFile>([
    classesTotalSeries, classroomsPerSchoolSeries, ruralSchoolShareSeries, schoolsTotalSeries, siteAreaPerStudentSeries, smallSchoolShareSeries,
    smallSchoolsSeries, specialClassesSeries, specialStudentsSeries, studentsPerClassSeries, studentsPerTeacherSeries, studentsTotalSeries,
    teachersTotalSeries, zeroEntrantSchoolsSeries,
  ]),
};
export const QUESTIONS = questionsFile as unknown as EducationIssuesFile;
