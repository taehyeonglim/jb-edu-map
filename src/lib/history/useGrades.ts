"use client";

import { useEffect, useState } from "react";

import type { GradesFile } from "./types";

/** How many students each grade has had, loaded where it is shown. */
export function useGrades(): { grades: GradesFile | null; failed: boolean; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [grades, setGrades] = useState<GradesFile | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/data/grades.json", { cache: "no-cache", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then((file: GradesFile) => file.version === 1 ? file : Promise.reject(new Error(`unknown version ${file.version}`)))
      .then((file) => { if (!controller.signal.aborted) setGrades(file); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  return { grades, failed, retry: () => { setFailed(false); setGrades(null); setAttempt((n) => n + 1); } };
}
