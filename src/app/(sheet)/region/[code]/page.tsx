import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import GradeBars from "@/components/panels/GradeBars";
import Photo from "@/components/sheet/Photo";
import SheetSection from "@/components/sheet/SheetSection";
import SheetTitle, { SheetLink } from "@/components/sheet/SheetTitle";
import Sources from "@/components/sheet/Sources";
import YearTable from "@/components/sheet/YearTable";
import Words from "@/components/ui/Words";
import { formatInt } from "@/lib/format";
import { REGION_CODES } from "@/lib/geo/regions";
import { ACTIVE_PROFILE } from "@/lib/profiles";
import { HISTORY } from "@/lib/sheet/data";
import { sheetMetadata } from "@/lib/sheet/metadata";
import { regionPath } from "@/lib/sheet/paths";
import { pictureLabel, pictureOutline } from "@/lib/sheet/picture";
import { regionSheet } from "@/lib/sheet/region";
import { longDate, signed } from "@/lib/sheet/wording";

type Props = { params: Promise<{ code: string }> };

export const generateStaticParams = () => REGION_CODES.map((code) => ({ code }));
/** Any other address gets the finished page of not-found.tsx. */
export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const sheet = regionSheet((await params).code);
  if (!sheet) return {};
  const { code, name, lead, years } = sheet;
  return sheetMetadata(regionPath(code), name, `${lead.join(" ")} ${name} 학교의 ${years[0]}~${years[years.length - 1]}년 학생 수와 학년별 학생 수를 볼 수 있습니다.`);
}

export default async function RegionPage({ params }: Props) {
  const sheet = regionSheet((await params).code);
  if (!sheet) notFound();
  const { code, name, lead, years, students, rows, grades, counts, levels, gone, ranking, mapHref } = sheet;
  const first = years[0], last = years[years.length - 1], most = ranking[0].students;
  return <>
    <div className="sheet-hero">
      <div className="sheet-lead">
        <SheetTitle path={regionPath(code)} name={name} />
        <p className="sheet-say"><Words>{lead.join(" ")}</Words></p>
        <p className="sheet-note">{longDate(HISTORY.referenceDates[years.length - 1])} 기준입니다.</p>
        <Link className="sheet-go" href={mapHref} prefetch={false}>지도에서 보기</Link>
      </div>
      <Photo place={pictureLabel(code)} label={name} outline={pictureOutline(code)}
        others={REGION_CODES.filter((other) => other !== code).map((other) => ({ ...pictureLabel(other), path: regionPath(other), name: ranking.find((one) => one.code === other)!.name }))} />
    </div>

    <YearTable name={name} years={years} students={students} rows={rows} />

    <SheetSection title={`초1은 ${formatInt(grades.youngest.now)}명, 고3은 ${formatInt(grades.oldest.now)}명입니다`}
      note={grades.special > 0 ? `특수학교 학생 ${formatInt(grades.special)}명은 학년 자료가 없어 빠져 있습니다.` : undefined}>
      <div className="sheet-grades"><GradeBars rows={grades.rows} max={grades.max} first={grades.first} year={last} /></div>
    </SheetSection>

    <SheetSection title={`학교 ${counts.main}곳${counts.branch ? `과 분교장 ${counts.branch}곳` : ""}`} note={`학생이 많은 순서입니다. 끝의 숫자는 ${first}년보다 늘거나 줄어든 학생입니다.`}>
      {levels.map(({ label, schools }) => (
        <div key={label} className="sheet-level">
          <h3>{label} {schools.length}곳</h3>
          <ul className="sheet-schools">
            {schools.map((school) => <li key={school.path}><SheetLink path={school.path} name={school.name} prefetch={false} /><span>{school.students === null ? "자료 없음" : `${formatInt(school.students)}명`}</span><span>{school.change === null ? "신설" : signed(school.change)}</span></li>)}
          </ul>
        </div>
      ))}
    </SheetSection>

    {gone.length > 0 && (
      <SheetSection title={`${first}년 뒤로 폐교한 학교 ${gone.length}곳`}>
        <ul className="sheet-near">
          {gone.map((school) => <li key={school.path}><SheetLink path={school.path} name={school.name} prefetch={false} /><span>{school.closedIn}년 조사부터 폐교</span><span>{school.last.year}년 학생 {formatInt(school.last.students)}명</span></li>)}
        </ul>
      </SheetSection>
    )}

    <SheetSection title={`${ACTIVE_PROFILE.province.shortName} ${ranking.length}개 시군`} note="학생이 많은 순서입니다.">
      <ol className="sheet-ranking">
        {ranking.map((region) => (
          <li key={region.code} aria-current={region.current || undefined}>
            {region.current ? <strong>{region.name}</strong> : <SheetLink path={regionPath(region.code)} name={region.name} />}
            <span aria-hidden="true"><i style={{ width: `${(region.students / most) * 100}%` }} /></span>
            <span>{formatInt(region.students)}명</span>
          </li>
        ))}
      </ol>
    </SheetSection>

    <Sources />
  </>;
}
