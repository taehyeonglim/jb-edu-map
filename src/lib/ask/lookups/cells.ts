/** How numbers and their sources are written in a table. */
import { formatInt, formatPercent } from "../../format";
import type { IndicatorDef } from "../../indicators/types";
import { longDate } from "../../sheet/wording";
import { BUNDLE, HISTORY } from "../data";
import type { Cell, Lookup } from "../table";

/** "+" or "−" for a size that does not read as zero. */
export const sign = (value: number, size: string) => (/[1-9]/.test(size) ? (value > 0 ? "+" : "−") : "");
export const words = (text: string): Cell => ({ text });
export const people = (value: number): Cell => ({ text: `${formatInt(value)}명`, value, counts: true });
export const percent = (value: number): Cell => ({ text: formatPercent(value), value });
export function rate(value: number | null): Cell | null {
  if (value === null) return null;
  const size = formatPercent(Math.abs(value));
  return { text: sign(value, size) + size, value };
}

const UNITS: Record<string, string> = { 교: "곳", "명/학급": "명" };
const unitOf = ({ unit }: IndicatorDef) => UNITS[unit] ?? unit;
const bare = (def: IndicatorDef, value: number) => def.format(value).replace(/(%|㎡)$/, "");
export const amount = (def: IndicatorDef, value: number | null | undefined): Cell | null =>
  value == null ? null : { text: bare(def, value) + unitOf(def), value, ...(def.kind === "count" && { counts: true }) };
export function difference(def: IndicatorDef, value: number | null): Cell | null {
  if (value === null) return null;
  const size = bare(def, Math.abs(value)), unit = unitOf(def);
  return { text: `${sign(value, size)}${size}${unit === "%" ? "%p" : unit}`, value };
}

type Known = number | null | undefined;
export const changeOf = (then: Known, now: Known) => (then == null || now == null ? null : now - then);
export const rateOf = (then: Known, now: Known) => (!then || now == null ? null : ((now - then) / then) * 100);

type Source = Lookup["source"];
export const on = (iso: string) => `${longDate(iso)} 기준`;
/** The survey of one year, of two that are compared, or of all: "2022~2026년 4월 1일 기준". */
export function survey(...years: number[]): Source {
  const dates = years.map((year) => HISTORY.referenceDates[HISTORY.years.indexOf(year)]), last = dates[dates.length - 1];
  const together = dates.every((date) => date.slice(4) === last.slice(4));
  const earlier = together ? years.slice(0, -1).map((year) => `${year}년`) : dates.slice(0, -1).map(longDate);
  return { ...HISTORY.source, date: years.length > 2 && together ? `${years[0]}~${on(last)}` : [...earlier, on(last)].join("과 ") };
}
export const fileSource = ({ id }: IndicatorDef): Source => {
  const { source: { name, url }, referenceDate } = BUNDLE.indicators[id];
  return { name, url, date: on(referenceDate) };
};
