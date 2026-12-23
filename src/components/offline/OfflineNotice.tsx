"use client";

import { useFromCopy, useOnline } from "@/lib/offline/state";

/** What the map cannot show without a connection, and where the rest comes from. */
export default function OfflineNotice() {
  const online = useOnline(), fromCopy = useFromCopy();
  if (online && !fromCopy) return null;
  return (
    <div className="max-w-full rounded border border-line bg-surface/90 px-2 py-1 text-[11px] text-ink" role="status">
      {online ? (
        <p>
          이 기기에 저장해 둔 자료입니다.{" "}
          <button type="button" className="pointer-events-auto underline" onClick={() => window.location.reload()}>새로 고침</button>
        </p>
      ) : <p>오프라인입니다. {fromCopy && "이 기기에 저장해 둔 자료를 보여 줍니다. "}배경지도와 건물은 연결되면 보입니다.</p>}
    </div>
  );
}
