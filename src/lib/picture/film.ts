/** Plays through the surveys and keeps what a canvas shows meanwhile. */

export interface FilmType { name: "MP4" | "WebM"; extension: "mp4" | "webm"; mimeType: string }

/** H.264 first: slides and messengers open it. MP4 with anything else inside opens almost nowhere, so WebM comes next. */
const TYPES: FilmType[] = [
  ...["avc1.640033", "avc1.640028", "avc1.42E01F"].map((codec) => ({ name: "MP4", extension: "mp4", mimeType: `video/mp4;codecs=${codec}` }) as const),
  ...["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].map((mimeType) => ({ name: "WebM", extension: "webm", mimeType }) as const),
];

function canRecord(mimeType: string): boolean {
  if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream) return false;
  return MediaRecorder.isTypeSupported(mimeType);
}

/** The best film this browser can make, or null if it makes none. */
export function filmType(supported = canRecord): FilmType | null {
  return TYPES.find((type) => supported(type.mimeType)) ?? null;
}

const FIRST_MS = 1700, NEXT_MS = 1900, LAST_MS = 3800;

/** How long each survey stays on screen, and how long the film gets where the device keeps up. */
export function filmPlan(years: readonly number[]): { stays: number[]; ms: number } {
  const stays = years.map((_, i) => (i === years.length - 1 ? LAST_MS : i === 0 ? FIRST_MS : NEXT_MS));
  return { stays, ms: stays.reduce((sum, stay) => sum + stay, 0) };
}

/** Records the canvas until `finish`, which returns the film. */
export function recordCanvas(canvas: HTMLCanvasElement, { mimeType }: FilmType): { finish: () => Promise<Blob>; cancel: () => void } {
  const stream = canvas.captureStream(30);
  // Thousands of single lights need more than a talking head does.
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = ({ data }) => { if (data.size) parts.push(data); };
  const release = () => stream.getTracks().forEach((track) => track.stop());
  const finished = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => { release(); resolve(new Blob(parts, { type: mimeType.split(";")[0] })); };
    recorder.onerror = () => { release(); reject(new Error("영상을 만들지 못했습니다.")); };
  });
  finished.catch(() => {}); // cancelled films have nobody waiting for them
  recorder.start(1000);
  return {
    finish: () => { if (recorder.state !== "inactive") recorder.stop(); return finished; },
    cancel: () => { if (recorder.state !== "inactive") recorder.stop(); release(); },
  };
}
