"use client";

import { lazy, Suspense, useState } from "react";

import type { AskPanelProps } from "./AskPanel";

const loadPanel = () => import("./AskPanel");
const AskPanel = lazy(loadPanel);

/** Fetches the panel before it is needed. */
export const prepareAsk = () => { void loadPanel(); };

/** 지도에게 묻기: beside the map, or below it on a phone. Closing it hides it, so that its answers are still there the next time. */
export default function Ask(panel: AskPanelProps) {
  const { open, onClose } = panel;
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  if (!opened) return null;
  return (
    <aside
      aria-label="지도에게 묻기"
      hidden={!open}
      className="cyber-ask cyber-frame"
      data-map-obstacle="ask"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing) return;
        // Otherwise the map lets go of its 시군 as well.
        event.preventDefault();
        onClose();
      }}
    >
      <Suspense fallback={<p role="status" className="p-4 text-sm text-ink-muted">묻기 여는 중…</p>}><AskPanel {...panel} /></Suspense>
    </aside>
  );
}
