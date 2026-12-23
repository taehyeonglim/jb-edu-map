import { ViewTransition, type CSSProperties } from "react";
import Link from "next/link";

import { PICTURE } from "@/lib/sheet/picture";
import small from "./province/province-1200.webp";
import large from "./province/province-2400.webp";

interface Place {
  /** In pixels of the picture. */
  x: number;
  y: number;
}

const at = ({ x, y }: Place) => ({ "--x": x / PICTURE.width, "--y": y / PICTURE.height }) as CSSProperties;

/** The light screen of the map, held still, with the place the page is about. */
export default function Photo({ place, label, outline, others = [] }: {
  place: Place;
  label: string;
  /** Rings around a 시군. A school has a circle instead. */
  outline?: [number, number][][];
  others?: (Place & { path: string; name: string })[];
}) {
  return (
    <div className="sheet-photo" style={at(place)}>
      {/* Two fixed sizes made with the picture; there is nothing for an image service to do. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={small.src} srcSet={`${small.src} ${small.width}w, ${large.src} ${large.width}w`} sizes="(min-width: 900px) min(100vw, 1440px), 175vw"
        width={PICTURE.width} height={PICTURE.height} alt="" fetchPriority="high" />
      {outline && (
        <svg viewBox={`0 0 ${PICTURE.width} ${PICTURE.height}`} aria-hidden="true">
          <path fillRule="evenodd" d={outline.map((ring) => `M${ring.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`).join("")} />
        </svg>
      )}
      {/* On the way from page to page the mark travels over the picture, which stays. */}
      <ViewTransition name="sheet-mark" share="sheet-move" default="none">
        <p className="sheet-mark" aria-hidden="true">{!outline && <i />}<span>{label}</span></p>
      </ViewTransition>
      {others.length > 0 && (
        <nav aria-label="사진에서 다른 시군 고르기">
          {others.map(({ path, name, ...spot }) => <Link key={path} href={path} style={at(spot)}>{name}</Link>)}
        </nav>
      )}
    </div>
  );
}
