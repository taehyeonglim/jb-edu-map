"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";

import { prepareFinder } from "@/components/find/Finder";
import GradeBars from "@/components/panels/GradeBars";
import Words from "@/components/ui/Words";
import { ARRIVE_MS, CHANGE_MS, soft } from "@/components/world/scale";
import type { SceneNumber } from "@/lib/commands/mapCommand";
import type { RunCommand } from "@/lib/commands/useMapCommand";
import type { DataBundle } from "@/lib/data/types";
import { gradeRows } from "@/lib/history/grades";
import type { SchoolHistoryFile } from "@/lib/history/types";
import { useGrades } from "@/lib/history/useGrades";
import { ACTIVE_PROFILE } from "@/lib/profiles";
import { storyScenes } from "@/lib/story/scenes";
import { useReducedMotion } from "@/lib/useReducedMotion";

export interface StoryProps {
  /** The scene in the address. */
  at: SceneNumber;
  /** The newest survey, whatever year is on screen. */
  latest: DataBundle;
  history: SchoolHistoryFile | null;
  /** Whether the map draws one light per student. */
  lights: boolean;
  /** The survey of this step is still on its way. */
  waiting: boolean;
  /** The finder is open in front of it. */
  busy: boolean;
  run: RunCommand;
  onScene: (scene: SceneNumber) => void;
  /** Puts the lights out, to let them come down once more. */
  onCurtain: () => void;
  onFind: () => void;
  onClose: () => void;
}

/** The end of a scene, however many steps it has. */
const END = Infinity;
const count = (value: number) => value.toLocaleString("ko-KR");

/** A number that runs to its value in the time its lights need. */
function Rolling({ value, from, ms }: { value: number; from: number; ms: number }) {
  const element = useRef<HTMLSpanElement>(null);
  const shown = useRef(from);
  useLayoutEffect(() => {
    const start = shown.current, began = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const t = ms ? Math.min(1, Math.max(0, now - began) / ms) : 1;
      shown.current = Math.round(start + (value - start) * soft(t));
      element.current!.textContent = count(shown.current);
      if (t < 1) frame = requestAnimationFrame(draw);
    };
    draw(began);
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return <span ref={element} className="cyber-story-number" />;
}

const Icon = ({ path, solid }: { path: string; solid?: boolean }) => <svg viewBox="0 0 16 16" aria-hidden="true" data-solid={solid || undefined}><path d={path} /></svg>;

/**
 * 이야기: the map tells what it shows, one sentence at a time. Each step is a
 * map command, so the story needs no map of its own. It stops as soon as
 * someone touches the map, ends when something else is chosen, and Back
 * leaves it.
 */
export default function Story({ at, latest, history, lights, waiting, busy, run, onScene, onCurtain, onFind, onClose }: StoryProps) {
  const reduceMotion = useReducedMotion();
  const { grades, failed, retry } = useGrades();
  const scenes = useMemo(() => storyScenes({ bundle: latest, history, grades, lights }), [latest, history, grades, lights]);
  const scene = scenes[at - 1];

  const [playing, setPlaying] = useState(!reduceMotion);
  const [over, setOver] = useState(false);
  // Entered while it does not play, a scene shows how it ends.
  const [place, setPlace] = useState({ at, step: playing ? 0 : END });
  if (place.at !== at) {
    setPlace({ at, step: playing ? 0 : END });
    setOver(false);
  }
  if (busy && playing) setPlaying(false);
  const step = Math.min(place.step, scene.steps.length - 1);
  const { headline, count: number, command, ms } = scene.steps[step];
  const running = playing && !waiting && !busy;

  // ---- the map
  const show = useEffectEvent(() => {
    if (at === 1 && playing && lights) onCurtain();
    run({ ...command, story: at }, { history: "replace" });
  });
  const commandKey = JSON.stringify(command);
  useEffect(() => { show(); }, [at, commandKey]);

  // ---- the time
  /** What is left of the step on screen, so that it goes on where it was stopped. */
  const clock = useRef({ step: "", left: 0 });
  const stepKey = `${at}/${step}/${ms}`;
  const advance = useEffectEvent(() => {
    if (step < scene.steps.length - 1) setPlace({ at, step: step + 1 });
    else if (at < scenes.length) onScene(at + 1 as SceneNumber);
    else {
      setPlaying(false);
      setOver(true);
    }
  });
  useEffect(() => {
    if (!running) return;
    if (clock.current.step !== stepKey) clock.current = { step: stepKey, left: ms };
    const began = performance.now();
    const timer = setTimeout(advance, clock.current.left);
    return () => {
      clearTimeout(timer);
      clock.current.left -= performance.now() - began;
    };
  }, [running, stepKey, ms]);

  const toggle = () => {
    if (playing) return setPlaying(false);
    setPlaying(true);
    if (over) onScene(1);
    else if (place.step === END) {
      clock.current.step = "";
      setPlace({ at, step: 0 });
    }
  };
  const move = (by: number) => { if (scenes[at - 1 + by]) onScene(at + by as SceneNumber); };

  // ---- hands
  const root = useRef<HTMLElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    // One frame later the finder, which may have opened the story, has let go of the focus.
    const frame = requestAnimationFrame(() => playButton.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(frame);
      if (document.fullscreenElement) void document.exitFullscreen();
      // Whoever has gone on to something else keeps the focus there.
      if (document.activeElement !== document.body) return;
      const back = opener !== document.body && opener?.isConnected ? opener : document.getElementById("school-map");
      if (back instanceof HTMLElement) back.focus({ preventScroll: true });
    };
  }, []);

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (event.metaKey || event.ctrlKey || event.altKey || target?.closest('[role="dialog"], input, select, textarea')) return;
    const act = ["ArrowRight", "PageDown"].includes(event.key) ? () => move(1)
      : ["ArrowLeft", "PageUp"].includes(event.key) ? () => move(-1)
      : event.key === "Escape" ? onClose
      // A button that has the focus answers to the space bar by itself.
      : event.key === " " && !target?.closest("button") ? toggle
      : null;
    if (!act) return;
    event.preventDefault();
    event.stopPropagation();
    act();
  });
  useEffect(() => {
    // Before the map and the panels, which have uses of their own for these keys.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
  useEffect(() => {
    const stage = root.current!.parentElement!;
    const stop = (event: Event) => { if (!root.current?.contains(event.target as Node)) setPlaying(false); };
    const options = { capture: true, passive: true };
    for (const name of ["pointerdown", "wheel"]) stage.addEventListener(name, stop, options);
    return () => { for (const name of ["pointerdown", "wheel"]) stage.removeEventListener(name, stop, options); };
  }, []);

  // ---- the words
  const [before, after = ""] = number === undefined ? [headline] : headline.split(count(number));
  const { latestYear } = latest.manifest;
  const pyramid = scene.id === "grades" && grades ? gradeRows(grades, null, latestYear) : null;

  return (
    <section ref={root} aria-label="이야기" className="cyber-story">
      <p className="cyber-story-brand cyber-brand">{ACTIVE_PROFILE.province.shortName}교육지도</p>
      <div className="cyber-story-corner" data-map-obstacle="header">
        {document.fullscreenEnabled && <button type="button" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>전체 화면</button>}
        <button type="button" onClick={onClose} aria-label="이야기 닫기" aria-keyshortcuts="Escape">닫기</button>
      </div>
      <div className="cyber-story-column" data-map-obstacle="story">
        <div className="cyber-story-words">
          <div aria-live="polite">
            <div key={at} className="cyber-story-text">
              <h2>
                <span data-testid="story-headline" aria-hidden="true">
                  {before}
                  {number !== undefined && <Rolling value={number} from={at === 1 && playing && lights ? 0 : number} ms={reduceMotion ? 0 : at === 1 ? ARRIVE_MS : CHANGE_MS} />}
                  {after}
                </span>
                {/* While the surveys go by, only the one they lead to is read out. */}
                <span className="sr-only">{playing ? scene.steps[scene.steps.length - 1].headline : headline}</span>
              </h2>
              {scene.body.map((sentence) => <p key={sentence}><Words>{sentence}</Words></p>)}
            </div>
          </div>
          {pyramid && <div className="cyber-story-chart"><GradeBars {...pyramid} year={latestYear} /></div>}
          {scene.id === "grades" && failed && <p>학년별 자료를 불러오지 못했습니다. <button type="button" className="cyber-story-retry" onClick={retry}>다시 시도</button></p>}
          {scene.id === "yours" && <button type="button" className="cyber-story-find" onClick={onFind} onPointerEnter={prepareFinder} onFocus={prepareFinder}>우리 학교 찾기</button>}
        </div>
        <div className="cyber-story-source">
          {scene.key && <p data-mark={scene.key.mark}>{scene.key.label}</p>}
          {scene.note && <p>{scene.note}</p>}
          <p>{scene.source}</p>
        </div>
        <div className="cyber-story-controls">
          {/* Not `disabled`, which would take the focus away from someone who goes through the scenes with it. */}
          <button type="button" aria-label="이전 장면" aria-keyshortcuts="ArrowLeft" aria-disabled={at === 1 || undefined} onClick={() => move(-1)}><Icon path="M10 3 5 8l5 5" /></button>
          <button ref={playButton} type="button" aria-label={playing ? "멈춤" : over ? "처음부터 다시 보기" : "재생"} aria-keyshortcuts="Space" onClick={toggle}><Icon solid path={playing ? "M4 3h3v10H4zM9 3h3v10H9z" : "M4.5 2.5v11L13.5 8z"} /></button>
          <button type="button" aria-label="다음 장면" aria-keyshortcuts="ArrowRight" aria-disabled={at === scenes.length || undefined} onClick={() => move(1)}><Icon path="m6 3 5 5-5 5" /></button>
          <ol aria-label="장면">
            {scenes.map(({ id, name, steps }, index) => {
              const here = index + 1 === at;
              return (
                <li key={id}>
                  <button type="button" aria-label={`${index + 1}. ${name}`} title={name} aria-current={here ? "step" : undefined} data-told={index + 1 < at || undefined} onClick={() => onScene(index + 1 as SceneNumber)}>
                    {here && <i key={String(place.step === END)} data-whole={over || place.step === END || undefined} style={{ animationDuration: `${steps.reduce((sum, one) => sum + one.ms, 0)}ms`, animationPlayState: running ? "running" : "paused" }} />}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
