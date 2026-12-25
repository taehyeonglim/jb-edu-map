"use client";

import { lazy, Suspense, useEffect, useEffectEvent, useRef } from "react";

import type { FinderListProps } from "./FinderList";

const loadList = () => import("./FinderList");
const FinderList = lazy(loadList);

/** Fetches the list and its search before they are needed, so that the first letter typed is not lost. */
export const prepareFinder = () => { void loadList(); };

/** ⌘K: goes to a school, a 시군, a metric, a question or a survey by name. */
export default function Finder({ open, onOpenChange, onChoose, onAsk, ...list }: Omit<FinderListProps, "onClose"> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const toggle = useEffectEvent(() => onOpenChange(!open));

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // With a Korean keyboard `key` can be the letter on the same key, so the key itself counts too.
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || (event.key.toLowerCase() !== "k" && event.code !== "KeyK")) return;
      event.preventDefault();
      if (!event.repeat) toggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // After the map has had the network and the processor to itself.
  useEffect(() => {
    const timer = setTimeout(prepareFinder, 2500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (open) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      // Written out for the parts of the app that look for an open dialog before they answer to Escape.
      role="dialog"
      aria-label="찾기"
      className="cyber-finder"
      onClose={() => onOpenChange(false)}
      onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onOpenChange(false); }}
    >
      {open && (
        <Suspense fallback={<p role="status" className="p-4 text-sm text-ink-muted">찾기 여는 중…</p>}>
          <FinderList
            {...list}
            onChoose={(item) => { onOpenChange(false); onChoose(item); }}
            onAsk={onAsk && ((question) => { onOpenChange(false); onAsk(question); })}
            onClose={() => onOpenChange(false)}
          />
        </Suspense>
      )}
    </dialog>
  );
}
