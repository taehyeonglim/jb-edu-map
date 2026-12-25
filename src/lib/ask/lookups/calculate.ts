/** Arithmetic with the cells of earlier tables, so that units, places and surveys stay with the result. */
import { formatDecimal, formatPercent } from "../../format";
import type { Cell, Lookup, Row } from "../table";
import { rate, sign } from "./cells";

export const OPERATIONS = ["sum", "difference", "times", "share", "change_rate", "per"] as const;
export interface CellName { table: string; row: string; column: string }

const names = (all: Iterable<{ name: string }>) => [...all].map(({ name }) => name).join(", ");

function read({ table, row, column }: CellName, tables: ReadonlyMap<string, Lookup>) {
  const lookup = tables.get(table);
  if (!lookup) throw new Error(`${table} 표가 없습니다. 지금까지의 표: ${[...tables.keys()].join(", ") || "없음"}`);
  const line = lookup.rows.find(({ name }) => name === row), at = lookup.columns.findIndex(({ name }) => name === column);
  if (!line) throw new Error(`${table} 표에 ‘${row}’ 줄이 없습니다. 있는 줄: ${names(lookup.rows)}`);
  if (at < 0) throw new Error(`${table} 표에 ‘${column}’ 열이 없습니다. 있는 열: ${names(lookup.columns)}`);
  const cell = line.cells[at];
  if (cell?.value === undefined) throw new Error(`${table} 표의 ‘${row}’ ‘${column}’ 칸에는 숫자가 없습니다.`);
  const [, decimals, unit] = /^[+−]?[\d,]+(?:\.(\d+))?(.*)$/.exec(cell.text)!;
  return { ...cell, value: cell.value, row, unit, digits: decimals?.length ?? 0, about: line.about, years: line.years ?? lookup.columns[at].years, source: lookup.source };
}

type Part = ReturnType<typeof read>;
/** One number at two surveys. */
const twoSurveys = ([a, b]: CellName[], [one, other]: Part[]) =>
  a.row === b.row && one.about.join() === other.about.join() && (a.table === b.table || a.column === b.column)
  && one.years.length === 1 && other.years.length === 1 && one.years[0] !== other.years[0];
/** Who has more and who has less, where that can be said. */
function overOf([one, other]: Part[]): Row["over"] {
  const [more, less] = one.value > other.value ? [one.about, other.about] : [other.about, one.about];
  const over: Row["over"] = [more.filter((key) => !less.includes(key)), less.filter((key) => !more.includes(key))];
  return one.value !== other.value && over.every(({ length }) => length) ? over : undefined;
}

export function calculate({ operation, cells }: { operation: (typeof OPERATIONS)[number]; cells: CellName[] }, tables: ReadonlyMap<string, Lookup>): Lookup {
  const parts = cells.map((cell) => read(cell, tables));
  if (parts.length < 2) throw new Error("둘 이상의 칸을 주세요.");
  const compares = operation === "difference" || operation === "change_rate", change = compares && twoSurveys(cells, parts);
  // What changed is told forwards, whichever of the two surveys was given first.
  if (change && parts[0].years[0] < parts[1].years[0]) parts.reverse();
  const [first, second] = parts;
  if (operation !== "sum" && parts.length > 2) throw new Error("칸 두 개만 주세요.");
  if (operation !== "per" && parts.some(({ unit }) => unit !== first.unit)) throw new Error(`단위가 다릅니다: ${parts.map(({ text }) => text).join(", ")}`);
  if (operation === "sum" && !parts.every(({ counts }) => counts)) throw new Error("비율은 더할 수 없습니다. 수만 더할 수 있습니다.");
  if (operation !== "sum" && operation !== "difference" && !second.value) throw new Error("0으로 나눌 수 없습니다.");

  const written = parts.map(({ row, text }) => `${row} ${text}`), digits = Math.max(...parts.map((part) => part.digits)), ratio = first.value / second.value;
  const divided = written.join(" ÷ ");
  const [name, cell] = ((): [string, Cell] => {
    switch (operation) {
      case "sum": {
        const value = parts.reduce((sum, part) => sum + part.value, 0);
        return [written.join(" + "), { text: `${formatDecimal(value, digits)}${first.unit}`, value, counts: true }];
      }
      case "difference": {
        const value = first.value - second.value, size = formatDecimal(Math.abs(value), digits);
        return [written.join(" − "), { text: `${sign(value, size)}${size}${first.unit === "%" ? "%p" : first.unit}`, value }];
      }
      case "times": return [divided, { text: `${formatDecimal(ratio, 1)}배`, value: ratio }];
      case "per": return [divided, { text: `${formatDecimal(ratio, 1)}${first.unit}`, value: ratio }];
      case "share": return [divided, { text: formatPercent(ratio * 100), value: ratio * 100 }];
      case "change_rate": return [`${written[1]}에서 ${first.row === second.row ? first.text : written[0]}으로`, rate((ratio - 1) * 100)!];
    }
  })();
  const over = compares && !change && overOf(parts);
  return {
    title: "계산", rowTitle: "식", columns: [{ name: "결과", years: [], ...(change && { change: true }) }],
    rows: [{
      name, about: [...new Set(parts.flatMap(({ about }) => about))], ...(over && { over }),
      years: [...new Set(parts.flatMap(({ years }) => years))].sort((a, b) => a - b), cells: [cell],
    }],
    notes: [], source: first.source, scope: [],
  };
}
