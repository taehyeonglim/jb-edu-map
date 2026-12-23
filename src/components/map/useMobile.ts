"use client";

import { useEffect, useState } from "react";

const QUERY = "(max-width: 767px)";

/** Phones draw fewer pixels, tilt the city less and take larger touches. */
export function useMobile(): boolean {
  const [mobile, setMobile] = useState(() => window.matchMedia(QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia(QUERY);
    const update = () => setMobile(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return mobile;
}
