/** Takes pictures and films of the map. The map itself is only asked to pose. */
import type { Dispatch, SetStateAction } from "react";

import type { MapFrame, Shoot } from "@/components/map/useShoot";
import type { MapMarks } from "@/lib/legend";
import type { PictureCaption } from "@/lib/picture/caption";
import { filmPlan, recordCanvas, type FilmType } from "@/lib/picture/film";
import { filmSize, stillRatio } from "@/lib/picture/size";
import { loadPictureFont, paintMap, writeSheet } from "./paint";

export type CaptionOf = (marks: MapMarks, world: boolean) => PictureCaption;
/** Says what the map has to pose for, as a React state does. */
export type Pose = Dispatch<SetStateAction<Shoot | null>>;
export interface Shot { blob: Blob; caption: PictureCaption; width: number; height: number }

/** The names on the map find their places a moment after everything else. */
const SETTLE_MS = 350;
/** Long enough for a slow device to load a survey and to draw the lights in full size. */
const PATIENCE_MS = 15_000;
/** 30 pictures a second. A frame that comes a little early counts as well. */
const FILM_FRAME_MS = 1000 / 30 - 4;
const NOTHING_DRAWN = "지도를 그리지 못해 저장할 그림을 만들지 못했습니다. 페이지를 새로 고친 뒤 다시 해 주세요.";
const OUT_OF_SIGHT = "화면이 가려져 영상 만들기를 멈췄습니다. 이 화면을 켜 둔 채 다시 만들어 주세요.";
const RESIZED = "화면 크기가 바뀌어 영상 만들기를 멈췄습니다. 다시 만들어 주세요.";
const TOO_SLOW = "기기가 느려 영상에 모든 연도를 담지 못했습니다. 다른 탭과 앱을 닫고 다시 만들어 주세요.";

/** One session with the map, from its making on. It ends once: with a shot, with a reason why there is none, or with null. */
export class Shooting {
  readonly done: Promise<Shot | null>;
  over = false;
  private resolve!: (shot: Shot | null | Promise<Shot>) => void;
  private reject!: (error: Error) => void;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly pose: Pose, private readonly shoot: Shoot, private readonly onEnd = () => {}) {
    this.done = new Promise((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
    this.expectFrame();
    pose(shoot);
  }

  /** Gives up if this is not called again in time. */
  expectFrame() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.stop(NOTHING_DRAWN), PATIENCE_MS);
  }

  finish(shot: Promise<Shot>) {
    if (this.end()) this.resolve(shot);
  }

  /** Without a reason nobody has to be told. */
  stop(because?: string) {
    if (!this.end()) return;
    if (because) this.reject(new Error(because));
    else this.resolve(null);
  }

  private end(): boolean {
    if (this.over) return false;
    this.over = true;
    clearTimeout(this.timer);
    this.onEnd();
    // Later, because the map may be in the middle of a frame. By then another session may have begun.
    queueMicrotask(() => this.pose((now) => (now === this.shoot ? null : now)));
    return true;
  }
}

/** Tells whether the map has stood still long enough. */
function settling() {
  let since: number | null = null;
  return (still: boolean, time: number) => {
    since = still ? since ?? time : null;
    return since !== null && time - since >= SETTLE_MS;
  };
}

export function shootStill(pose: Pose, captionOf: CaptionOf): Shooting {
  const settled = settling(), ratio = stillRatio(window.innerWidth, window.innerHeight);
  const session = new Shooting(pose, {
    ratio,
    onFrame(frame) {
      if (session.over || !settled(frame.still, frame.time)) return;
      const page = { width: frame.width, height: frame.height }, caption = captionOf(frame.marks, frame.world !== null);
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(page.width * ratio), height: Math.round(page.height * ratio) });
      const context = canvas.getContext("2d")!;
      paintMap(context, frame);
      session.finish((async () => {
        const font = await loadPictureFont(JSON.stringify(caption));
        context.drawImage(writeSheet({ page, canvas, caption, font }), 0, 0);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error(NOTHING_DRAWN);
        return { blob, caption, width: canvas.width, height: canvas.height };
      })());
    },
  });
  return session;
}

/** Plays through the years on the screen and records them. The years are left at the last one. */
export function shootFilm({ pose, latest, years, type, onYear }: {
  pose: Pose;
  /** What the screen shows at the moment. */
  latest: { readonly current: { year: number; captionOf: CaptionOf } };
  years: readonly number[];
  type: FilmType;
  onYear: (year: number) => void;
}): Shooting {
  const { stays } = filmPlan(years), settled = settling();
  const canvas = document.createElement("canvas"), context = canvas.getContext("2d", { alpha: false })!;
  let font: string | null = null, page = { width: 0, height: 0 };
  let recording: ReturnType<typeof recordCanvas> | null = null, paintedAt = 0, asked = years[0];
  let written: { captionOf: CaptionOf; caption: PictureCaption; sheet: HTMLCanvasElement } | null = null;
  /** The survey in the film right now, and since when. */
  let shown = { year: 0, since: 0 };

  const paint = (frame: MapFrame) => {
    const { year, captionOf } = latest.current;
    if (year !== shown.year) shown = { year, since: frame.time };
    // Another survey brings other words.
    if (written?.captionOf !== captionOf) {
      const caption = captionOf(frame.marks, frame.world !== null);
      written = { captionOf, caption, sheet: writeSheet({ page, canvas, caption, font: font!, years }) };
    }
    paintMap(context, frame);
    context.drawImage(written!.sheet, 0, 0);
    paintedAt = frame.time;
  };
  const ask = (year: number) => { asked = year; onYear(year); };
  const onHide = () => { if (document.hidden) session.stop(OUT_OF_SIGHT); };
  document.addEventListener("visibilitychange", onHide);
  const onEnd = () => {
    document.removeEventListener("visibilitychange", onHide);
    recording?.cancel();
  };

  ask(years[0]);
  const session = new Shooting(pose, {
    ratio: null,
    onFrame(frame) {
      if (session.over) return;
      if (recording) return film(frame, recording);
      if (font === null) {
        font = "";
        const letters = JSON.stringify(latest.current.captionOf(frame.marks, frame.world !== null));
        void loadPictureFont(`${letters}자료 없음0123456789,.%년`).then((loaded) => { font = loaded; });
      }
      if (!settled(frame.still && !!font && latest.current.year === years[0], frame.time)) return;
      page = { width: frame.width, height: frame.height };
      Object.assign(canvas, filmSize(page.width, page.height));
      paint(frame);
      recording = recordCanvas(canvas, type);
    },
  }, onEnd);
  function film(frame: MapFrame, { finish }: ReturnType<typeof recordCanvas>) {
    session.expectFrame();
    if (frame.width !== page.width || frame.height !== page.height) return session.stop(RESIZED);
    if (frame.time - paintedAt >= FILM_FRAME_MS) paint(frame);
    // Counted from when a survey is in the film, not from when it was asked for: a slow device would leave one out.
    const turn = years.indexOf(shown.year), over = frame.time - shown.since - stays[turn];
    if (over < 0) return;
    if (turn < years.length - 1) {
      if (over > PATIENCE_MS) return session.stop(TOO_SLOW);
      const next = years[turn + 1];
      return queueMicrotask(() => { if (!session.over && asked !== next) ask(next); });
    }
    const { caption } = written!, { width, height } = canvas;
    session.finish(finish().then((blob) => ({ blob, caption, width, height })));
  }
  return session;
}
