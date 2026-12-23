"use client";

import { useEffect, useRef, useState } from "react";

import { askMap } from "@/lib/ask/client";
import { afterEvent, newTurn, remembered, stopped, type Turn } from "@/lib/ask/turns";
import type { AskRequest } from "@/lib/ask/types";
import type { RunCommand } from "@/lib/commands/useMapCommand";

/** The questions and what has come of them, newest first. There is one answer at a time: a new question stops the one before it. */
export function useAsk(run: RunCommand) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const request = useRef<AbortController | null>(null);
  const lastId = useRef(0);
  // An answer moves the map long after it was asked for, and by then there is a newer way to do that.
  const runNow = useRef(run);
  useEffect(() => { runNow.current = run; });
  useEffect(() => () => request.current?.abort(), []);

  const stop = () => {
    request.current?.abort();
    request.current = null;
    setTurns((all) => all.map(stopped));
  };

  /** `instead` is the turn whose question is asked once more. */
  const ask = (question: string, map: AskRequest["map"], instead?: number) => {
    stop();
    const controller = new AbortController(), id = ++lastId.current;
    request.current = controller;
    setTurns((all) => [newTurn(id, question), ...all.filter((turn) => turn.id !== instead)]);
    let moved = false;
    void askMap({ question, earlier: remembered(turns), map }, {
      signal: controller.signal,
      onEvent: (event) => {
        if (controller.signal.aborted) return;
        setTurns((all) => all.map((turn) => (turn.id === id ? afterEvent(turn, event) : turn)));
        if (event.type !== "map") return;
        // One Back takes the whole answer back.
        runNow.current(event.command, { history: moved ? "replace" : "push", mapOnly: true });
        moved = true;
      },
    });
  };

  /** Forgets everything but the newest question. */
  const forget = () => setTurns((all) => all.slice(0, 1));

  return { turns, ask, stop, forget };
}
