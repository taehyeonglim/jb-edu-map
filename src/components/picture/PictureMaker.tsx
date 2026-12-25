"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { download } from "@/lib/export";
import { useYear } from "@/lib/history/YearProvider";
import { pictureName } from "@/lib/picture/caption";
import { filmPlan, filmType } from "@/lib/picture/film";
import { shootFilm, shootStill, type CaptionOf, type Pose, type Shooting, type Shot } from "./shooting";

export interface PictureMakerProps {
  onShoot: Pose;
  captionOf: CaptionOf;
  onFilming: (filming: boolean) => void;
  onClose: () => void;
}

/** A shot as a file that can be shown, saved and sent. */
interface Saved { file: File; url: string; /** What it shows, for those who cannot see it. */ words: string; facts: string }

const megabytes = (size: number) => `${(size / 1024 / 1024).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}MB`;
const save = ({ blob, width, height }: Shot, name: string, words: string, format: string): Saved => ({
  file: new File([blob], name, { type: blob.type }), url: URL.createObjectURL(blob), words,
  facts: `${format} · ${width}×${height} · ${megabytes(blob.size)}`,
});
const canSend = (file: File) => !!(navigator as Partial<Navigator>).canShare?.({ files: [file] });

function useSaved() {
  const [saved, setSaved] = useState<Saved | null>(null);
  useEffect(() => () => { if (saved) URL.revokeObjectURL(saved.url); }, [saved]);
  return [saved, setSaved] as const;
}

export default function PictureMaker({ onShoot, captionOf, onFilming, onClose }: PictureMakerProps) {
  const { years, year, fixedBecause, error: yearError, setYear } = useYear();
  const [image, setImage] = useSaved();
  const [film, setFilm] = useSaved();
  const [filming, setFilming] = useState<Shooting | null>(null);
  const [said, setSaid] = useState("그림 만드는 중…");
  const [problem, setProblem] = useState<string | null>(null);
  const [type] = useState(() => filmType());
  // Both are known before there is a picture, so that nothing moves when it arrives. It has the shape of the window.
  const [sends] = useState(() => canSend(new File(["x"], "map.png", { type: "image/png" })));
  const [shape] = useState(() => innerWidth / innerHeight);
  const latest = useRef({ year, captionOf });
  useLayoutEffect(() => { latest.current = { year, captionOf }; });

  useEffect(() => {
    const session = shootStill(onShoot, (...what) => latest.current.captionOf(...what));
    session.done.then((shot) => {
      if (!shot) return;
      const { title, headline, details } = shot.caption;
      setImage(save(shot, pictureName(shot.caption, "png"), [title, headline, ...details].join(", "), "PNG"));
      setSaid("");
    }, (error: Error) => { setProblem(error.message); setSaid(""); });
    return () => session.stop();
  }, [onShoot, setImage]);

  useEffect(() => { if (filming && yearError) filming.stop(yearError); }, [filming, yearError]);
  useEffect(() => () => filming?.stop(), [filming]);

  const startFilm = () => {
    if (!type) return;
    const before = year;
    const session = shootFilm({ pose: onShoot, latest, years, type, onYear: setYear });
    const over = () => {
      setYear(before);
      setFilming(null);
      onFilming(false);
    };
    session.done.then((shot) => {
      over();
      if (!shot) return;
      const { title, place } = shot.caption, ends = [years[0], years[years.length - 1]] as const;
      setFilm(save(shot, pictureName(shot.caption, type.extension, ends), `${title}, ${place}, ${ends[0]}년부터 ${ends[1]}년까지`, type.name));
      setSaid("영상을 만들었습니다.");
    }, (error: Error) => { over(); setProblem(error.message); });
    setProblem(null);
    setSaid("");
    setFilming(session);
    onFilming(true);
  };

  if (filming) return (
    <div className="cyber-save-filming">
      <p role="status">영상 만드는 중 · {year}년</p>
      <button type="button" onClick={() => filming.stop()}>취소</button>
    </div>
  );

  const shown = film ?? image;
  const keep = (saved: Saved | null, done: string) => () => {
    if (!saved) return;
    download(saved.file.name, saved.url);
    setSaid(done);
  };
  const send = async () => {
    if (!shown) return;
    // Closing the list of apps again is no failure.
    await navigator.share({ files: [shown.file], title: shown.file.name }).then(() => setSaid("보냈습니다."), () => {});
  };
  const noFilm = fixedBecause ?? (type ? null : "이 브라우저는 영상 만들기를 지원하지 않습니다.");
  return (
    <>
      <div className="cyber-save-head">
        <h2>지도 저장</h2>
        <button type="button" aria-label="닫기" onClick={onClose}>✕</button>
      </div>
      {(shown || !problem) && (
        <div className="cyber-save-stage" data-empty={!shown} style={{ aspectRatio: shape }}>
          {film ? <video key={film.url} src={film.url} aria-label={film.words} controls autoPlay loop muted playsInline />
            // eslint-disable-next-line @next/next/no-img-element -- made on this page, so there is nothing to optimize
            : image && <img src={image.url} alt={image.words} />}
        </div>
      )}
      <p className="cyber-save-facts"><span>{shown?.facts}</span><span role="status">{said}</span></p>
      {problem && <p role="alert" className="cyber-save-problem">{problem}</p>}
      <div className="cyber-save-actions">
        <button type="button" disabled={!image} data-main={!film} onClick={keep(image, "이미지를 저장했습니다.")}>이미지 저장</button>
        {film ? <button type="button" data-main="true" onClick={keep(film, "영상을 저장했습니다.")}>영상 저장</button>
          : <button type="button" disabled={!image || !!noFilm} aria-describedby="save-film-hint" onClick={startFilm}>영상 만들기</button>}
        {sends && <button type="button" disabled={!shown || !canSend(shown.file)} onClick={send}>보내기</button>}
      </div>
      <p className="cyber-save-hint">
        {!film && <span id="save-film-hint">{noFilm ?? `영상은 ${years[0]}년부터 ${years[years.length - 1]}년까지 차례로 보여주며 약 ${Math.round(filmPlan(years).ms / 1000)}초입니다. `}</span>}
        출처와 기준일이 함께 들어가고, 배경 지도와 건물은 빠집니다.
      </p>
    </>
  );
}
