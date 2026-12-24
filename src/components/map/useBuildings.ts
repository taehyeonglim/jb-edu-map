"use client";

import { useCallback, useMemo, useState } from "react";

import { askInFrame } from "@/lib/buildings/frame";
import { buildingSource } from "@/lib/buildings/vworld";
import { useReconnects } from "@/lib/offline/state";
import { SITE_URL, VWORLD_KEY } from "@/lib/site";
import { makeBuildingLayer } from "./layers/buildingLayer";
import { buildingsActive, type Scene } from "./scene";

const source = VWORLD_KEY ? buildingSource({ key: VWORLD_KEY, domain: SITE_URL, ask: askInFrame }) : null;

/** The buildings of the streets on screen, and how loading them went. */
export function useBuildings({ enabled, scene, zoom, mobile, issueActive }: {
  enabled: boolean;
  scene: Scene;
  zoom: number;
  mobile: boolean;
  issueActive: boolean;
}) {
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const onStatus = useCallback((id: string, error: boolean, time?: string) => {
    queueMicrotask(() => {
      setFailed((old) => {
        if (old.has(id) === error) return old;
        const next = new Set(old);
        if (error) next.add(id);
        else next.delete(id);
        return next;
      });
      if (time) setFetchedAt(time);
    });
  }, []);
  const retry = useCallback(() => {
    setFailed(new Set());
    setAttempt((n) => n + 1);
  }, []);
  const tries = attempt + useReconnects();
  const offered = enabled && source !== null;
  const visible = offered && buildingsActive(scene, zoom, mobile);
  const layer = useMemo(
    () => (visible ? makeBuildingLayer({ mobile, issueActive, retry: tries, source, onStatus }) : null),
    [visible, mobile, issueActive, tries, onStatus],
  );
  return { layer, offered, visible, fetchedAt, incomplete: failed.size > 0, retry };
}
