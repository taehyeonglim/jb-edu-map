"use client";

import { lazy, Suspense, useEffect, useRef, useState } from "react";

import type { PictureMakerProps } from "./PictureMaker";

const PictureMaker = lazy(() => import("./PictureMaker"));

/** 지도 저장: the map as an image, or as a film of its years. */
export default function SavePicture({ open, onOpenChange, onShoot, captionOf }: Pick<PictureMakerProps, "onShoot" | "captionOf"> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [filming, setFilming] = useState(false);
  const close = () => onOpenChange(false);

  useEffect(() => {
    if (open) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      // Written out for the parts of the app that look for an open dialog before they answer to Escape.
      role="dialog"
      aria-label="지도 저장"
      className="cyber-save"
      // The map is what is being filmed, so nothing may stand in front of it.
      data-filming={filming}
      onClose={close}
      onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }}
      onClick={(event) => { if (!filming && event.target === event.currentTarget) close(); }}
    >
      {open && (
        <Suspense fallback={<p role="status" className="p-4 text-sm text-ink-muted">지도 저장 여는 중…</p>}>
          <PictureMaker onShoot={onShoot} captionOf={captionOf} onFilming={setFilming} onClose={close} />
        </Suspense>
      )}
    </dialog>
  );
}
