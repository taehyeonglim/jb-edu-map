import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import Photo from "@/components/sheet/Photo";
import SheetSection from "@/components/sheet/SheetSection";
import SheetTitle, { SheetLink } from "@/components/sheet/SheetTitle";
import SizeDots from "@/components/sheet/SizeDots";
import Sources, { SourceLink } from "@/components/sheet/Sources";
import YearTable from "@/components/sheet/YearTable";
import Words from "@/components/ui/Words";
import { formatDecimal, formatInt } from "@/lib/format";
import { HISTORY } from "@/lib/sheet/data";
import { sheetMetadata } from "@/lib/sheet/metadata";
import { regionPath } from "@/lib/sheet/paths";
import { pictureSpot } from "@/lib/sheet/picture";
import { longDate } from "@/lib/sheet/wording";
import { schoolSheet, schoolSlugs } from "@/lib/sheet/school";

type Props = { params: Promise<{ id: string }> };

export const generateStaticParams = () => schoolSlugs().map((id) => ({ id }));
/** Any other address gets the finished page of not-found.tsx. A notFound() in here would send an empty one, for the browser to build. */
export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const sheet = schoolSheet((await params).id);
  if (!sheet) return {};
  const { path, name, kind, region, lead, years } = sheet;
  return sheetMetadata(path, name, `${region.name} ${kind}. ${lead.join(" ")} ${years[0]}~${years[years.length - 1]}년 학생, 학급, 교원 수와 가까운 학교를 볼 수 있습니다.`);
}

export default async function SchoolPage({ params }: Props) {
  const sheet = schoolSheet((await params).id);
  if (!sheet) notFound();
  const { path, name, kind, region, open, lead, notes, years, students, rows, among, nearby, spot, mapHref, placeSource } = sheet;
  return <>
    <div className="sheet-hero">
      <div className="sheet-lead">
        <SheetTitle path={path} name={name} />
        <p className="sheet-say"><Words>{lead.join(" ")}</Words></p>
        <p className="sheet-note"><Link href={regionPath(region.code)}>{region.name}</Link>{open ? "에 있는" : "에 있던"} {kind}입니다.{open && ` ${longDate(HISTORY.referenceDates[HISTORY.referenceDates.length - 1])} 기준입니다.`}</p>
        {notes.map((note) => <p key={note} className="sheet-note">{note}</p>)}
        <Link className="sheet-go" href={mapHref} prefetch={false}>지도에서 보기</Link>
      </div>
      <Photo place={pictureSpot(spot)} label={name} />
    </div>

    <YearTable name={name} years={years} students={students} rows={rows} />

    {among && (
      <SheetSection title={`학생 수는 ${among.scope} ${among.sizes.length}곳 중 ${among.rank}번째입니다`}
        note={`점 하나가 학교 한 곳이고, 오른쪽일수록 학생이 많습니다. 한가운데 학교는 ${Number.isInteger(among.median) ? formatInt(among.median) : formatDecimal(among.median, 1)}명입니다.`}>
        <SizeDots sizes={among.sizes} mine={among.mine} name={name} />
      </SheetSection>
    )}

    <SheetSection title={`가까운 ${kind.split(" ")[0]}`} note="학교 사이의 직선거리입니다.">
      <ul className="sheet-near">
        {nearby.map((school) => <li key={school.path}><SheetLink path={school.path} name={school.name} /><span>{school.distance}</span><span>{formatInt(school.students)}명</span></li>)}
      </ul>
    </SheetSection>

    <Sources>
      <li>{placeSource.own ? "학교 위치" : "가까운 학교의 위치"}: <SourceLink href={placeSource.url}>{placeSource.name}</SourceLink>, {placeSource.on} {placeSource.checked ? "확인" : "기준"}</li>
    </Sources>
  </>;
}
