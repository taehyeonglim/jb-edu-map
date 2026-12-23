"use client";

import { useCallback, useMemo, useState } from "react";

import { useReconnects } from "@/lib/offline/state";
import { makeBuildingLayer } from "./layers/buildingLayer";
import { buildingsActive, type Scene } from "./scene";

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
  const visible = enabled && buildingsActive(scene, zoom, mobile);
  const layer = useMemo(
    () => (visible ? makeBuildingLayer({ mobile, issueActive, retry: tries, onStatus }) : null),
    [visible, mobile, issueActive, tries, onStatus],
  );
  return { layer, visible, fetchedAt, incomplete: failed.size > 0, retry };
}
