"use client";

import { Command } from "cmdk";
import { josa } from "es-hangul";
import { useMemo, useState } from "react";

import type { DataBundle } from "@/lib/data/types";
import { findItems, type FindItem, type FindKind } from "@/lib/find/items";
import { search } from "@/lib/find/search";
import type { SchoolHistoryFile } from "@/lib/history/types";

const HEADINGS: Record<FindKind, string> = { action: "바로 하기", region: "시군", school: "학교", indicator: "지도 지표", issue: "교육문제", year: "조사 연도" };

export interface FinderListProps {
  /** The newest survey, whatever year is on screen. */
  latest: DataBundle;
  /** Adds closed schools and former names once it is here. */
  history: SchoolHistoryFile | null;
  /** Things to do rather than places to go. */
  actions: readonly FindItem[];
  /** False while the map shows something that has no other survey. */
  yearly: boolean;
  onChoose: (item: FindItem) => void;
  /** Hands what has been typed over to 지도에게 묻기, where that exists. */
  onAsk?: (question: string) => void;
  onClose: () => void;
}

export default function FinderList({ latest, history, actions, yearly, onChoose, onAsk, onClose }: FinderListProps) {
  const [query, setQuery] = useState("");
  const items = useMemo(() => [...findItems(latest, history).filter(({ kind }) => yearly || kind !== "year"), ...actions], [latest, history, actions, yearly]);
  const typed = query.trim() !== "";
  const groups = useMemo(() => typed
    ? search(items, query)
    : (["action", "region"] as const).map((kind) => ({ kind, items: items.filter((item) => item.kind === kind), more: 0 })), [items, query, typed]);
  const count = groups.reduce((sum, group) => sum + group.items.length + group.more, 0);

  return (
    <Command label="찾기" shouldFilter={false} loop vimBindings={false}>
      <div className="cyber-finder-box">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM10.4 10.4 14 14" /></svg>
        <Command.Input value={query} onValueChange={setQuery} autoFocus placeholder="학교·시군·지표 이름, 초성도 됩니다" />
        <button type="button" onClick={onClose} aria-label="찾기 닫기"><kbd>Esc</kbd><span aria-hidden="true">닫기</span></button>
      </div>
      <p role="status" className="sr-only">{typed ? `${count}건` : ""}</p>
      <Command.List label="찾은 것">
        {groups.map((group) => (
          <Command.Group key={group.kind} heading={HEADINGS[group.kind]}>
            {group.items.map((item) => (
              <Command.Item key={item.id} value={item.id} onSelect={() => onChoose(item)}>
                <strong>{item.name}</strong>
                <span className="cyber-finder-detail">{item.detail}</span>
                {item.aside && <span className="cyber-finder-aside">{item.aside}</span>}
              </Command.Item>
            ))}
            {group.more > 0 && <p className="cyber-finder-more">외 {group.more.toLocaleString("ko-KR")}건 · 더 입력하면 좁혀집니다</p>}
          </Command.Group>
        ))}
        {!groups.length && (
          <p className="cyber-finder-none"><strong>‘{query.trim()}’{/[가-힣]$/.test(query.trim()) ? josa.pick(query.trim(), "을/를") : "을(를)"} 찾지 못했습니다.</strong> 학교, 시군, 지표 이름의 일부나 초성으로 찾아보세요.</p>
        )}
        {onAsk && typed && (
          <Command.Group heading="지도에게 묻기">
            <Command.Item value="ask" onSelect={() => onAsk(query.trim())}>
              <strong>{query.trim()}</strong>
              <span className="cyber-finder-detail">묻기 창에 옮겨 적기</span>
            </Command.Item>
          </Command.Group>
        )}
      </Command.List>
      <footer>
        <span>초성으로도 찾습니다 · ㅈㅈㅊㄷ → 전주초등학교</span>
        <span>학생 수는 {latest.schools.referenceDate.stats} 기준</span>
      </footer>
    </Command>
  );
}
