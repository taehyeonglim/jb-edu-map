"use client";

import { useCallback, useMemo, useRef, type MouseEvent, type PointerEvent, type RefObject } from "react";
import type { Deck, PickingInfo, Viewport } from "@deck.gl/core";
import type { DeckGLRef } from "@deck.gl/react";

import { isRegionCode, type RegionCode } from "@/lib/geo/regions";
import type { PositionedSchool } from "@/lib/schools/filter";
import { recordE2eEvent } from "./e2eBridge";

/** A press that moves further than this many pixels is a drag. */
const DRAG_PX = 6;
const onMapCanvas = (target: EventTarget) => target instanceof HTMLCanvasElement && target.id === "deckgl-overlay";

/** Turns presses on the map into a chosen school or 시군. */
export function useSchoolPicking({ deckRef, schools, mobile, schoolsFirst, pointsVisible, blocked, selectedCode, onSelectRegion, onSelectSchool, reselect }: {
  deckRef: RefObject<DeckGLRef | null>;
  schools: readonly PositionedSchool[];
  mobile: boolean;
  /** A press near a school chooses it, not the 시군 it stands in. */
  schoolsFirst: boolean;
  pointsVisible: boolean;
  blocked: boolean;
  selectedCode: RegionCode | null;
  onSelectRegion: (code: RegionCode | null) => void;
  onSelectSchool: (id: string) => void;
  /** Flies back to the 시군 that is already chosen. */
  reselect: () => void;
}) {
  /** Capturing or stopping pointerup would leave deck.gl's gesture pressed, so a forgiving hit is resolved after its click. */
  const nearbySchoolId = useCallback((x: number, y: number, viewport?: Viewport, deck?: Deck | null) => {
    if (!pointsVisible) return null;
    const radius = mobile ? 14 : 9;
    const hit = deck?.pickObject({ x, y, radius, layerIds: ["schools", "school-columns", "schools-special"] });
    const id = (hit?.object as { id?: string } | undefined)?.id;
    if (id) return id;
    if (!viewport) return null;
    let closest: { id: string; distance: number } | null = null;
    for (const school of schools) {
      const [schoolX, schoolY] = viewport.project([school.lng, school.lat]);
      const distance = Math.hypot(schoolX - x, schoolY - y);
      if (distance <= radius && (!closest || distance < closest.distance)) closest = { id: school.id, distance };
    }
    return closest?.id ?? null;
  }, [mobile, schools, pointsVisible]);

  const selectRegion = useCallback((code: string, info?: PickingInfo) => {
    if (!isRegionCode(code)) return;
    // A press a few pixels beside a school dot lands on the 시군 below it.
    if (info && schoolsFirst) {
      const schoolId = nearbySchoolId(info.x, info.y, info.viewport, info.layer?.context.deck);
      if (schoolId) return onSelectSchool(schoolId);
    }
    recordE2eEvent({ type: "region-click", code, picked: true });
    // Choosing the same 시군 again changes nothing in the address, so the camera is sent back by hand.
    if (code === selectedCode) reselect();
    else onSelectRegion(code);
  }, [schoolsFirst, nearbySchoolId, onSelectSchool, selectedCode, reselect, onSelectRegion]);

  const press = useRef<{ x: number; y: number; id: number; moved: boolean; handled: boolean } | null>(null);

  /** Runs for every click on the map. A 시군 that was hit has already been handled by its own layer. */
  const onDeckClick = useCallback((info: PickingInfo) => {
    if (press.current) press.current.handled = true;
    recordE2eEvent({
      type: "deck-click",
      code: (info.object as { properties?: { code?: string } } | undefined)?.properties?.code,
      picked: info.picked,
    });
    if (info.picked) return;
    const schoolId = schoolsFirst ? nearbySchoolId(info.x, info.y, info.viewport, deckRef.current?.deck) : null;
    if (schoolId) onSelectSchool(schoolId);
    else if (selectedCode !== null) onSelectRegion(null);
  }, [deckRef, schoolsFirst, nearbySchoolId, onSelectSchool, selectedCode, onSelectRegion]);

  /**
   * deck.gl's tap recognizer can miss a slow press or a busy GPU frame. The
   * browser's own click follows pointerup, so this fallback cannot hide the
   * release from the controller. Clicks deck.gl has handled and drags skip it.
   */
  const pressHandlers = useMemo(() => ({
    onPointerDownCapture(event: PointerEvent<HTMLElement>) {
      press.current = event.isPrimary && event.button === 0 && onMapCanvas(event.target)
        ? { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false, handled: false }
        : null;
    },
    onPointerMoveCapture(event: PointerEvent<HTMLElement>) {
      const start = press.current;
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_PX) start.moved = true;
    },
    onPointerCancelCapture() { press.current = null; },
    onClickCapture(event: MouseEvent<HTMLElement>) {
      const start = press.current;
      press.current = null;
      if (!start || start.handled || start.moved || blocked || !schoolsFirst || event.button !== 0 || !onMapCanvas(event.target)) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_PX) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      const deck = deckRef.current?.deck;
      const schoolId = nearbySchoolId(event.clientX - bounds.left, event.clientY - bounds.top, deck?.getViewports()[0], deck);
      if (schoolId) onSelectSchool(schoolId);
    },
  }), [blocked, deckRef, nearbySchoolId, onSelectSchool, schoolsFirst]);

  return { selectRegion, onDeckClick, pressHandlers };
}
