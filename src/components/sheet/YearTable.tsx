import { formatInt } from "@/lib/format";
import { lightBlocks, lightColumns, type LightColumns } from "@/lib/sheet/charts";
import { sheetRow, type SheetRow } from "@/lib/sheet/wording";
import SheetSection from "./SheetSection";

/** Units of the drawing, not pixels: a column is as wide as its place in the table allows. */
const BOX = { width: 100, height: 230 };

function Lights({ chart: { across, pitch, rows, columns }, column }: { chart: LightColumns; column: number }) {
  const lights = columns[column], height = rows * pitch;
  return (
    <svg className="sheet-lights" viewBox={`0 0 ${BOX.width} ${height}`} data-pitch={pitch} aria-hidden="true">
      {lights && ([["lit", 0, lights.lit], ["out", lights.lit, lights.lit + lights.out]] as const).flatMap(([kind, from, to]) =>
        lightBlocks(from, to, across).map(({ x, y, w, h }) => (
          <rect key={`${kind}${y}`} data-lights={kind} x={x * pitch} y={height - (y + h) * pitch} width={w * pitch} height={h * pitch} fill={`url(#sheet-${kind})`} />
        )))}
    </svg>
  );
}

/** Lights as the map has them, standing on the table of the same years. */
export default function YearTable({ name, years, students, rows }: { name: string; years: number[]; students: (number | null)[]; rows: SheetRow[] }) {
  const chart = lightColumns(students, BOX), { unit, pitch } = chart;
  const any = students.some((value) => value), gone = chart.columns.some((column) => column && column.out > 0);
  return (
    <SheetSection title={`${years[0]}년부터 ${years[years.length - 1]}년까지`}
      note={any && `빛 하나가 학생 ${unit === 1 ? "한 " : formatInt(unit)}명입니다.${gone ? ` 어두운 점은 ${years[0]}년 뒤로 줄어든 학생입니다.` : ""}`}>
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <radialGradient id="sheet-glow">
            <stop offset="0" stopColor="#fff6e6" />
            <stop offset=".34" stopColor="#ffdcab" />
            <stop offset=".5" stopColor="var(--light)" stopOpacity=".7" />
            <stop offset="1" stopColor="var(--light)" stopOpacity=".08" />
          </radialGradient>
          {(["lit", "out"] as const).map((kind) => (
            <pattern key={kind} id={`sheet-${kind}`} width={pitch} height={pitch} patternUnits="userSpaceOnUse">
              <circle cx={pitch / 2} cy={pitch / 2} r={pitch * (kind === "lit" ? 0.5 : 0.2)} fill={kind === "lit" ? "url(#sheet-glow)" : "var(--light)"} fillOpacity={kind === "lit" ? 1 : 0.38} />
            </pattern>
          ))}
        </defs>
      </svg>
      <table className="sheet-years">
        <caption className="sr-only">{name}의 연도별 학생과 학급, 교원</caption>
        <thead>
          <tr>
            <td />
            {years.map((year, i) => <th key={year} scope="col"><Lights chart={chart} column={i} /><span>{year}년</span></th>)}
          </tr>
        </thead>
        <tbody>
          {[sheetRow("학생", "명", students), ...rows].map(({ label, values }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {values.map((value, i) => <td key={years[i]}>{value ?? <><span aria-hidden="true">–</span><span className="sr-only">자료 없음</span></>}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </SheetSection>
  );
}
