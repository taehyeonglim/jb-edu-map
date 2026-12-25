"use client";

import { Fragment, useLayoutEffect, useRef, useState } from "react";

import type { AskTable, Place, Spot } from "@/lib/ask/types";

/** How many rows a long table shows at first, and up to how many it is not long. */
const FIRST = 5, SHORT = 7;
const NUMBER = /^[+−]?\d[\d,.]*\D{0,3}$/;

export const spotId = (turn: number, spot: Spot) => `ask-${turn}-${spot.table}-${"note" in spot ? `note-${spot.note}` : `${spot.row}-${spot.column}`}`;

/** The rows on show, and where some are left out, how many. */
function fold(count: number, quoted: ReadonlySet<number>): { row: number; more?: number }[] {
  const lines: { row: number; more?: number }[] = [];
  for (let row = 0; row < count; row += 1) {
    let next = row;
    if (count > SHORT && row >= FIRST) while (next < count && !quoted.has(next)) next += 1;
    if (next - row > 1) {
      lines.push({ row, more: next - row });
      row = next - 1;
    } else lines.push({ row });
  }
  return lines;
}

/** Breaks a long name before 초등학교 rather than in the middle of a word. */
const Name = ({ of }: { of: string }) => of.split(/(?=(?:초등|중|고등)학교)/).map((part, index) => <Fragment key={index}>{index > 0 && <wbr />}{part}</Fragment>);

/** One table that an answer rests on. The cells it quotes are lit. */
export default function EvidenceTable({ turn, table, quoted, open, onPlace }: {
  turn: number;
  table: AskTable;
  quoted: readonly Spot[];
  open: boolean;
  onPlace: (place: Place) => void;
}) {
  const { id, title, rowTitle, columns, rows, notes, source, place } = table;
  const [whole, setWhole] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  // The surveys go from left to right, and the newest ones matter most.
  useLayoutEffect(() => { scroller.current!.scrollLeft = scroller.current!.scrollWidth; }, []);

  const lit = new Set(quoted.map((spot) => spotId(turn, spot)));
  const cellId = (spot: Spot) => {
    const name = spotId(turn, spot);
    return lit.has(name) ? { id: name, tabIndex: -1, "data-quoted": true } : {};
  };
  const quotedRows = new Set(quoted.flatMap((spot) => ("row" in spot ? [spot.row] : [])));
  const lines = whole ? rows.map((_, row) => ({ row, more: undefined })) : fold(rows.length, quotedRows);
  const words = columns.map((_, column) => (rows.some(({ cells }) => cells[column] && !NUMBER.test(cells[column])) ? true : undefined));

  return (
    <details open={open} className="cyber-ask-table">
      <summary>{title}</summary>
      <div ref={scroller} role="group" aria-label={title} tabIndex={0} className="cyber-ask-rows">
        <table aria-label={title}>
          <thead><tr><th scope="col">{rowTitle}</th>{columns.map((column, index) => <th key={column} scope="col" data-words={words[index]}>{column}</th>)}</tr></thead>
          <tbody>
            {lines.map(({ row, more }) => {
              if (more) return <tr key={`more-${row}`}><td colSpan={columns.length + 1}><button type="button" onClick={() => setWhole(true)}>{more}줄 더 보기</button></td></tr>;
              const { name, place: where, cells } = rows[row];
              return (
                <tr key={row}>
                  <th scope="row">{where ? <button type="button" title="지도에서 보기" onClick={() => onPlace(where)}><Name of={name} /></button> : <Name of={name} />}</th>
                  {cells.map((cell, column) => <td key={column} data-words={words[column]} {...cellId({ table: id, row, column })}>{cell ?? <span title="자료 없음">–</span>}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {notes.length > 0 && <ul>{notes.map((note, index) => <li key={note} {...cellId({ table: id, note: index })}>{note}</li>)}</ul>}
      <p><a href={source.url} target="_blank" rel="noreferrer">{source.name}</a> {source.date}</p>
      {place && <button type="button" onClick={() => onPlace(place)}>지도에서 보기</button>}
    </details>
  );
}
