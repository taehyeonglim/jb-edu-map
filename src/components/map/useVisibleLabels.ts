"use client";

import { useMemo } from "react";
import type { WebMercatorViewport } from "@deck.gl/core";

import type { PositionedSchool } from "@/lib/schools/filter";
import { declutterLabels, type LabelCandidate } from "./declutterLabels";
import type { RegionLabel } from "./layers/labelLayer";

/** School names appear at neighbourhood scale, independently of region selection. */
export const SCHOOL_LABEL_MIN_ZOOM = 15;

const NONE = { regions: [], schools: [] };

/** The names that fit on the screen as it is now without covering each other. */
export function useVisibleLabels({ viewport, fontReady, fontFamily, zoom, regions, regionText, selectedCode, schools, schoolText, schoolsVisible, highlightedSchoolId, cardSaysName, heightOfSchool }: {
  viewport: WebMercatorViewport | null;
  fontReady: boolean;
  fontFamily: string;
  zoom: number;
  regions: RegionLabel[];
  regionText: (code: string) => string;
  selectedCode: string | null;
  schools: PositionedSchool[];
  schoolText: (school: PositionedSchool) => string;
  schoolsVisible: boolean;
  highlightedSchoolId: string | null;
  /** The card of the chosen school covers its name on the map, and says it. */
  cardSaysName: boolean;
  heightOfSchool: (school: PositionedSchool) => number;
}): { regions: RegionLabel[]; schools: PositionedSchool[] } {
  return useMemo(() => {
    // Not all of them: 750 names would flash over the map, and drawing them once takes a second without a graphics chip.
    if (!viewport || !fontReady) return NONE;
    type Entry = { kind: "school"; value: PositionedSchool } | { kind: "region"; value: RegionLabel };
    const candidates: LabelCandidate<Entry>[] = regions.map((value) => ({
      value: { kind: "region", value },
      position: value.position,
      text: regionText(value.code),
      size: 14,
      priority: value.code === selectedCode ? 900 : 800,
    }));
    if (schoolsVisible) for (const value of schools) {
      const highlighted = value.id === highlightedSchoolId;
      if (highlighted ? cardSaysName : zoom < SCHOOL_LABEL_MIN_ZOOM) continue;
      candidates.push({
        value: { kind: "school", value },
        position: [value.lng, value.lat, heightOfSchool(value)],
        text: schoolText(value),
        size: 11,
        priority: highlighted ? 1000 : Math.min(700, (value.students ?? 0) / 10),
      });
    }
    const context = document.createElement("canvas").getContext("2d");
    const placed = declutterLabels(candidates, viewport, (text, size) => {
      if (!context) return text.length * size;
      context.font = `600 ${size}px ${fontFamily}`;
      return context.measureText(text).width;
    });
    return {
      schools: placed.flatMap((entry) => (entry.kind === "school" ? [entry.value] : [])),
      regions: placed.flatMap((entry) => (entry.kind === "region" ? [entry.value] : [])),
    };
  }, [viewport, fontReady, fontFamily, zoom, regions, regionText, selectedCode, schools, schoolText, schoolsVisible, highlightedSchoolId, cardSaysName, heightOfSchool]);
}
