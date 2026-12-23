"use client";

import { throttle, useQueryStates } from "nuqs";

import type { DataBundle } from "../data/types";
import type { SchoolHistoryFile } from "../history/types";
import { historyOf } from "../history/year";
import type { School } from "../schools/types";
import { afterFilterUpdate } from "../state/filterHistory";
import { ANALYSIS_REQUEST_EVENT, commandParsers } from "../state/urlState";
import { commandQuery, type CommandContext, type MapCommand } from "./mapCommand";

export interface CommandOptions {
  /** Also opens the panel that explains a metric. */
  analysis?: boolean;
  /** "replace" for the steps of something that is one place as a whole, such as a story. */
  history?: "push" | "replace";
  /** Changes nothing but the map: panels and the keyboard focus stay where they are. */
  mapOnly?: boolean;
}
export type RunCommand = (command: MapCommand, options?: CommandOptions) => void;

/**
 * Carries out map commands as one change of the address each, so that one Back
 * takes a command back. `arrive` does in the same moment what the address
 * cannot say: move the camera, make room on the screen.
 */
export function useMapCommand({ latest, history, issueSchools, arrive }: {
  /** The newest survey, whatever year is on screen. */
  latest: DataBundle;
  history: SchoolHistoryFile | null;
  /** The schools of the education question on the map. */
  issueSchools: readonly School[] | null;
  arrive: (command: MapCommand, mapOnly: boolean) => void;
}): RunCommand {
  const [, setQuery] = useQueryStates(commandParsers, { shallow: true });
  const { manifest, schools } = latest;
  const { years } = manifest.indicators.students_total;

  const known = (id: string): CommandContext["school"] => {
    const school = schools.schools.find((one) => one.id === id) ?? history?.closed.find((one) => one.id === id);
    if (!school) return undefined;
    const past = history && historyOf(history, id);
    return {
      name: school.name, level: school.level, regionCode: school.regionCode,
      inIssue: !!issueSchools?.some((one) => one.id === id),
      years: past ? history.years.filter((_, index) => past.students[index] !== null) : null,
    };
  };

  return (command, { analysis = false, history: entry = "push", mapOnly = false } = {}) => afterFilterUpdate(() => {
    const context: CommandContext = {
      latestYear: manifest.latestYear,
      yearly: (indicator) => (manifest.indicators[indicator]?.years.length ?? 0) > 1,
      school: command.school ? known(command.school) : undefined,
    };
    void setQuery(
      // A year the app does not have shows the newest survey.
      (now) => commandQuery(command, { ...now, year: now.year !== null && years.includes(now.year) ? now.year : null }, context, analysis),
      { history: entry, limitUrlUpdates: throttle(0) },
    );
    if (analysis) window.dispatchEvent(new Event(ANALYSIS_REQUEST_EVENT));
    arrive(command, mapOnly);
  });
}
