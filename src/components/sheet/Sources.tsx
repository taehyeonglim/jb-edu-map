import type { ReactNode } from "react";

import { HISTORY, MANIFEST } from "@/lib/sheet/data";
import SheetSection from "./SheetSection";

const { years } = HISTORY;
/** The borders in the picture, and the ground under it. */
const BORDERS = MANIFEST.sources.find(({ url }) => url.includes("admdongkor"))!;

export function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}

/** Where every number on the page comes from. `children`: what this page has besides. */
export default function Sources({ children }: { children?: ReactNode }) {
  return (
    <SheetSection title="자료">
      <ul className="sheet-sources">
        <li>학생, 학급, 교원: <SourceLink href={HISTORY.source.url}>{HISTORY.source.name}</SourceLink>, {years[0]}~{years[years.length - 1]}년 해마다 4월 1일 기준</li>
        {children}
        <li>사진: 이 지도의 입체 화면. 시군 경계는 <SourceLink href={BORDERS.url}>{BORDERS.name}</SourceLink>, 지형은 <SourceLink href="https://registry.opendata.aws/terrain-tiles">Mapzen Terrain Tiles</SourceLink>(USGS, NOAA)를 가공했습니다.</li>
      </ul>
    </SheetSection>
  );
}
