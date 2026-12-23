import { formatInt } from "@/lib/format";
import { sizeDots } from "@/lib/sheet/charts";

const BINS = 60, DOT = 10;

/** Every school of a kind as a dot over its number of pupils, with one of them picked out. */
export default function SizeDots({ sizes, mine, name }: { sizes: number[]; mine: number; name: string }) {
  const { max, ticks, dots } = sizeDots(sizes, BINS);
  const height = (Math.max(...dots.map(({ level }) => level)) + 1) * DOT;
  const x = (dots[mine].bin + 0.5) / BINS, top = height - (dots[mine].level + 1) * DOT;
  return (
    <div className="sheet-sizes" aria-hidden="true">
      <p style={{ left: `${x * 100}%`, transform: `translateX(${x * -100}%)` }}>{name} {formatInt(sizes[mine])}명</p>
      <svg viewBox={`0 0 ${BINS * DOT} ${height + 14}`}>
        <line x1={x * BINS * DOT} x2={x * BINS * DOT} y1="0" y2={top + 14} />
        {dots.map(({ bin, level }, i) => <circle key={i} data-mine={i === mine} cx={(bin + 0.5) * DOT} cy={height + 14 - (level + 0.5) * DOT} r={DOT * 0.36} />)}
      </svg>
      <ul>
        {ticks.map((tick) => <li key={tick} data-end={tick / max > 0.88} style={{ left: `${(tick / max) * 100}%` }}>{formatInt(tick)}명</li>)}
      </ul>
    </div>
  );
}
