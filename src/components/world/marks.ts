import { REGION_CODES } from "@/lib/geo/regions";
import type { MapMetricSpec, MetricColor } from "@/lib/mapMetrics";
import type { PositionedSchool } from "@/lib/schools/filter";

/** One school at one site. After a move the old site is another place: lights go out there and come on at the new one. */
export interface WorldMark {
  key: string;
  lng: number;
  lat: number;
  /** Always above zero. A school with 0 or without data has no mark here; the map shows it as a dot. */
  value: number;
  color: MetricColor;
  /** Stands outside the chosen 시군, so it steps back. */
  faint: boolean;
  chosen: boolean;
}

export interface WorldMarks {
  /** One light per person, one solid pillar per school, or nothing on the schools. */
  kind: "lights" | "pillars" | "none";
  /** The value that gets the tallest pillar. It covers all surveys, so years stay comparable. */
  peak: number;
  /** Height of that pillar as a share of the full height. */
  reach: number;
  schools: WorldMark[];
  /** Colours of whole 시군, for values that exist only per 시군. */
  plates: Record<string, MetricColor> | null;
}

/** A count of schools has one low height: tall pillars would claim an amount that is not there. */
const MEMBERSHIP_REACH = 0.09;
/** Over coloured 시군, whose colours have to stay in view. */
const OVERLAY_REACH = 0.2;
/** Nearly every school has a similar ratio. At full height they would only be a wall. */
const RATIO_REACH = 0.48;

export const placeKey = ({ id, lng, lat }: { id: string; lng: number; lat: number }) => `${id}@${lng},${lat}`;

/** Which of the three signs an indicator uses in the city scene, and what each school gets. */
export function marksFor({ metric, schools, chart, selectedCode, compareCode, chosenId }: {
  metric: MapMetricSpec;
  /** Every school the filters allow, in all 시군. */
  schools: readonly PositionedSchool[];
  /** 학교 표현 in the map settings. */
  chart: "auto" | "columns" | "dots";
  selectedCode: string | null;
  compareCode: string | null;
  chosenId: string | null;
}): WorldMarks {
  const plates = metric.kind === "region" || metric.regionOverlay
    ? Object.fromEntries(REGION_CODES.map((code) => [code, metric.regionColor(code)]))
    : null;
  if (metric.kind === "region" || chart === "dots" || metric.maximum <= 0) return { kind: "none", peak: 1, reach: 0, schools: [], plates };
  const light = chart === "auto" ? metric.light : null;
  return {
    kind: light ? "lights" : "pillars",
    peak: metric.maximum,
    reach: metric.kind === "category" ? MEMBERSHIP_REACH : plates ? OVERLAY_REACH : metric.unit.includes("/") ? RATIO_REACH : 1,
    schools: schools.flatMap((school): WorldMark[] => {
      const value = metric.value(school);
      return value === null || !Number.isFinite(value) || value <= 0 ? [] : [{
        key: placeKey(school), lng: school.lng, lat: school.lat, value,
        color: light?.color ?? metric.color(school),
        faint: selectedCode !== null && school.regionCode !== selectedCode && school.regionCode !== compareCode,
        chosen: school.id === chosenId,
      }];
    }),
    plates,
  };
}
