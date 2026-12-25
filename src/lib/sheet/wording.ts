import { formatDecimal, formatInt } from "../format";

export interface SheetRow {
  label: string;
  /** One per survey, with its unit. Null where there is nothing to say: no school, or nothing to divide by. */
  values: (string | null)[];
}

export const sheetRow = (label: string, unit: string, values: readonly (number | null)[], digits = 0): SheetRow =>
  ({ label, values: values.map((value) => (value === null ? null : `${formatDecimal(value, digits)}${unit}`)) });

/** "2026-04-01" → "2026년 4월 1일" */
export const longDate = (iso: string) => {
  const [year, month, day] = iso.split("-").map(Number);
  return `${year}년 ${month}월 ${day}일`;
};

/** How many pupils there are now next to how many there were in `year`. */
export function changeSince(year: number, then: number, now: number): string {
  if (now === then) return `${year}년과 같습니다.`;
  return `${year}년보다 ${formatInt(Math.abs(now - then))}명 ${now < then ? "적습니다" : "많습니다"}.`;
}

/** "+11", "−189", "0" */
export const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatInt(Math.abs(value))}`;

/** The words of a name, for a line to end behind one of them and nowhere else: "봉동초등학교", "양화분교장". */
export const nameWords = (name: string) => name.split(/(?<=학교|부속|부설)(?=..)/);
