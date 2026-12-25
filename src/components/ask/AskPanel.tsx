"use client";

import { Fragment, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";

import { examples, quotedIn, waits, type Turn } from "@/lib/ask/turns";
import { LONGEST_QUESTION, REMEMBERED, type Place, type Spot } from "@/lib/ask/types";
import type { RunCommand } from "@/lib/commands/useMapCommand";
import { useReducedMotion } from "@/lib/useReducedMotion";
import EvidenceTable, { spotId } from "./EvidenceTable";
import { useAsk } from "./useAsk";

export interface AskPanelProps {
  open: boolean;
  /** A question that was begun somewhere else. */
  draft: { question: string } | null;
  /** What the map shows, in the words it is shown with. */
  about: { showing: string; region: string | null; school: { name: string; region: string } | null; year: number };
  run: RunCommand;
  onClose: () => void;
}

const STAGES: Record<Turn["stage"], string> = {
  choosing: "어떤 자료를 볼지 고르는 중",
  writing: "찾은 자료로 답을 쓰는 중",
  rewriting: "자료에 없는 숫자가 있어 답을 다시 쓰는 중",
};
const FAILURES: Record<NonNullable<Turn["failed"]>, { says: string; again?: true }> = {
  unproven: { says: "답에 쓴 숫자를 자료에서 모두 확인하지 못해 답을 보여드리지 않습니다.", again: true },
  refused: { says: "이 질문에는 답하지 않습니다. 전북의 학교와 학생에 대해 물어보세요." },
  busy: { says: "지금은 질문이 많아 답하지 못합니다. 잠시 뒤에 다시 물어보세요.", again: true },
  limit: { says: "짧은 시간에 너무 많이 물었습니다. 10분 뒤에 다시 물어보세요.", again: true },
  spent: { says: "이번 달에 답할 수 있는 양을 모두 썼습니다. 지도와 찾기는 그대로 쓸 수 있습니다." },
  late: { says: "답을 쓰는 데 너무 오래 걸려 멈췄습니다. 질문을 짧게 나누어 보세요.", again: true },
  broken: { says: "지금은 답할 수 없습니다. 지도와 찾기는 그대로 쓸 수 있습니다.", again: true },
  cut: { says: "연결이 끊겼습니다. 인터넷 연결을 확인하고 다시 물어보세요.", again: true },
  stopped: { says: "멈췄습니다.", again: true },
};
const words = ({ answer, failed, stage }: Turn) => (answer ? answer.map(({ text }) => text).join("") : failed ? FAILURES[failed].says : STAGES[stage]);

/** The answer to one question, and below it what it rests on. */
function Answer({ turn, newest, onPlace, onAgain, onBack }: {
  turn: Turn;
  newest: boolean;
  onPlace: (place: Place) => void;
  onAgain: () => void;
  /** Takes the map back to where this answer has put it. */
  onBack: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const quoted = quotedIn(turn);
  const used = turn.tables.filter(({ id }) => quoted.has(id)), others = turn.tables.filter(({ id }) => !quoted.has(id));

  const show = (spot: Spot) => {
    const cell = document.getElementById(spotId(turn.id, spot));
    if (!cell) return;
    cell.closest("details")!.open = true;
    cell.focus({ preventScroll: true });
    cell.scrollIntoView({ block: "nearest", inline: "center", behavior: reduceMotion ? "auto" : "smooth" });
  };

  return (
    <>
      {turn.answer ? (
        <p className="cyber-ask-answer">
          {turn.answer.map(({ text, spot }, index) => (spot
            ? <button key={index} type="button" title="표에서 보기" onClick={() => show(spot)}>{text}</button>
            : <Fragment key={index}>{text}</Fragment>))}
        </p>
      ) : <p className="cyber-ask-stage" data-waiting={waits(turn)}>{words(turn)}</p>}
      {turn.failed && FAILURES[turn.failed].again && <button type="button" className="cyber-ask-link" onClick={onAgain}>다시 묻기</button>}
      {turn.place && <button type="button" className="cyber-ask-link" onClick={onBack}>지도에서 보기: {turn.place.says}</button>}
      {[...used, ...others].map((table) => (
        <EvidenceTable key={table.id} turn={turn.id} table={table} quoted={quoted.get(table.id) ?? []} open={newest && (!turn.answer || quoted.has(table.id))} onPlace={onPlace} />
      ))}
    </>
  );
}

/** What is inside the panel of 지도에게 묻기. */
export default function AskPanel({ open, draft, about, run, onClose }: AskPanelProps) {
  const { turns, ask, stop, forget } = useAsk(run);
  const [newest, ...past] = turns;
  const waiting = !!newest && waits(newest);
  const title = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const onPhone = () => window.matchMedia("(max-width: 1023px)").matches;

  const onOpen = useEffectEvent(() => {
    if (draft) box.current!.value = draft.question.slice(0, LONGEST_QUESTION);
    // On a slow phone the visitor may have tapped the box before this frame came.
    if (document.activeElement === box.current) return;
    // On a phone the keyboard would hide the suggestions.
    (onPhone() && !draft ? title : box).current?.focus({ preventScroll: true });
  });
  const onHide = useEffectEvent(stop);
  useEffect(() => {
    if (!open) return onHide();
    // One frame later the finder, which may have opened the panel, has let go of the focus.
    const frame = requestAnimationFrame(onOpen);
    return () => cancelAnimationFrame(frame);
  }, [open, draft]);

  // The newest question is on top.
  useLayoutEffect(() => { conversation.current!.scrollTop = 0; }, [newest?.id]);

  const send = (question: string, instead?: number) => ask(question, { ...about, school: about.school?.name ?? null }, instead);
  const submit = () => {
    const question = box.current!.value.trim();
    if (!question) return box.current!.focus();
    box.current!.value = "";
    if (onPhone()) box.current!.blur();
    send(question);
  };
  const parts = (turn: Turn) => ({
    turn,
    onPlace: (place: Place) => run(place, { mapOnly: true }),
    onAgain: () => send(turn.question, turn.id),
    onBack: () => { if (turn.place) run(turn.place.command, { mapOnly: true }); },
  });

  return (
    <>
      <header>
        <h2 ref={title} tabIndex={-1}>지도에게 묻기</h2>
        <button type="button" aria-label="지도에게 묻기 닫기" aria-keyshortcuts="Escape" onClick={onClose}>✕</button>
      </header>
      <form aria-busy={waiting} onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <textarea
          ref={box}
          rows={2}
          maxLength={LONGEST_QUESTION}
          enterKeyHint="send"
          aria-label="질문"
          aria-describedby="ask-note"
          placeholder="전북의 학교와 학생에 대해 물어보세요"
          onKeyDown={(event) => {
            // Enter also ends a syllable that is still being put together.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
        />
        {waiting
          // The second half of a double click on 묻기 lands here.
          ? <button type="button" onClick={(event) => { if (event.detail < 2) stop(); }}>멈추기</button>
          : <button type="submit">묻기</button>}
        <p id="ask-note">Claude가 이 지도의 자료에서 찾아 답합니다. 질문은 앞의 문답 {REMEMBERED}개, 지도에서 고른 지표·시군·학교와 함께 Anthropic에 전송되고 30일 동안 보관되니 개인정보를 쓰지 마세요.</p>
      </form>
      <p role="status" className="sr-only">{newest && words(newest)}</p>
      <div ref={conversation} className="cyber-ask-conversation">
        {newest ? (
          <article>
            <h3>{newest.question}</h3>
            <Answer key={newest.id} newest {...parts(newest)} />
          </article>
        ) : (
          <ul aria-label="이렇게 물어보세요">
            {examples(about).map((question) => <li key={question}><button type="button" onClick={() => send(question)}>{question}</button></li>)}
          </ul>
        )}
        {past.length > 0 && (
          <section aria-labelledby="ask-past">
            <h3 id="ask-past">앞에서 물은 것</h3>
            <button type="button" className="cyber-ask-link" onClick={forget}>모두 지우기</button>
            {past.map((turn) => (
              <details key={turn.id} className="cyber-ask-past">
                <summary>{turn.question}</summary>
                <Answer newest={false} {...parts(turn)} />
              </details>
            ))}
          </section>
        )}
      </div>
    </>
  );
}
