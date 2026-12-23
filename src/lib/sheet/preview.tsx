/** The picture that messengers and social networks show next to a link to a page. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

import { SITE_TITLE } from "../site";
import { HISTORY } from "./data";
import { clearOfWords, PICTURE } from "./picture";
import { longDate, nameWords } from "./wording";

export const PREVIEW = {
  size: { width: PICTURE.width, height: PICTURE.height },
  alt: "학교마다 학생 수만큼 빛이 쌓인 입체 지도",
};

const photo = readFile(join(process.cwd(), "src/components/sheet/province/province.jpg"));
const DATE = `${longDate(HISTORY.referenceDates[HISTORY.referenceDates.length - 1])} 기준`;

/** Google Fonts sends the format that a browser can read. This one is old enough to get a plain TrueType file, the only kind that can be drawn here. */
const BROWSER = "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1";

/** Noto Sans KR as on the pages, cut down to the letters of one picture: all of it would be several megabytes. */
async function letters(weight: 400 | 700, text: string) {
  const signal = AbortSignal.timeout(5000);
  const sheet = await fetch(`https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@${weight}&text=${encodeURIComponent([...new Set(text)].sort().join(""))}`, { signal, headers: { "User-Agent": BROWSER } });
  const url = (await sheet.text()).match(/src: url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)?.[1];
  if (!url) throw new Error("Google Fonts sent no file");
  const file = await fetch(url, { signal });
  if (!file.ok) throw new Error(`Google Fonts: ${file.status}`);
  return { name: "Noto Sans KR", weight, style: "normal" as const, data: await file.arrayBuffer() };
}

export async function previewImage({ name, lead, place, outline }: {
  name: string;
  lead: string[];
  /** In pixels of the picture. The map as a whole has none. */
  place?: { x: number; y: number };
  /** Rings around a 시군. A school has a circle instead. */
  outline?: [number, number][][];
}): Promise<Response> {
  const picture = await photo;
  try {
    const fonts = await Promise.all([letters(700, `${SITE_TITLE}${name}`), letters(400, `${lead.join("")}${DATE}`)]);
    // The map as a whole needs no line that says where the page belongs.
    const whole = name === SITE_TITLE, long = name.length > 9;
    // The words usually stand in the sky. 어청도 lies there: under it, then.
    const low = !!place && place.x < 500 && place.y < 330;
    return new ImageResponse(
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "44px 56px", color: "#ebf5fc", fontFamily: "Noto Sans KR", background: "#081421" }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={`data:image/jpeg;base64,${picture.toString("base64")}`} width={PICTURE.width} height={PICTURE.height} style={{ position: "absolute", top: 0, left: 0 }} />
        <div style={{ position: "absolute", top: 0, left: 0, width: 640, height: "100%", backgroundImage: "linear-gradient(90deg, rgba(8,20,33,.82), rgba(8,20,33,0))" }} />
        <svg width={PICTURE.width} height={PICTURE.height} viewBox={`0 0 ${PICTURE.width} ${PICTURE.height}`} style={{ position: "absolute", top: 0, left: 0 }}>
          {outline
            ? <path fillRule="evenodd" fill="rgba(235,245,252,.16)" stroke="#ebf5fc" strokeWidth="2.5" d={clearOfWords(outline).map((ring) => `M${ring.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`).join("")} />
            : place && <g fill="none"><circle cx={place.x} cy={place.y} r="20" stroke="rgba(4,12,20,.75)" strokeWidth="9" /><circle cx={place.x} cy={place.y} r="20" stroke="#ebf5fc" strokeWidth="4" /></g>}
        </svg>
        {!whole && (
          <div style={{ display: "flex", alignItems: "center", fontSize: 26, fontWeight: 700 }}>
            <div style={{ width: 16, height: 16, margin: "0 18px 0 4px", border: "2px solid #43cfe0", transform: "rotate(45deg)" }} />
            {SITE_TITLE}
          </div>
        )}
        <div style={{ display: "flex", marginTop: low ? "auto" : whole ? 8 : 26, maxWidth: 640, fontSize: whole ? 96 : long ? 54 : 74, fontWeight: 700, lineHeight: 1.18, letterSpacing: "-.045em", flexWrap: "wrap" }}>{nameWords(name).map((word) => <span key={word}>{word}</span>)}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: whole ? 28 : 16, fontSize: 34, lineHeight: 1.42, letterSpacing: "-.02em" }}>
          {lead.map((line) => <div key={line}>{line}</div>)}
        </div>
        <div style={{ display: "flex", marginTop: low ? 20 : "auto", color: "#afc2d0", fontSize: 24 }}>{DATE}</div>
      </div>,
      { ...PREVIEW.size, fonts },
    );
  } catch (error) {
    console.error("The preview goes without words:", error);
    return new Response(new Uint8Array(picture), { headers: { "Content-Type": "image/jpeg" } });
  }
}
