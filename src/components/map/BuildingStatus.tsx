/** Where the buildings come from, or why there are none yet. */
export default function BuildingStatus({ visible, fetchedAt, incomplete, onRetry }: {
  visible: boolean;
  fetchedAt: string | null;
  incomplete: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="max-w-full rounded border border-line bg-surface/90 px-2 py-1 text-[10px] text-ink-muted" role="status">
      {!visible ? (
        <p>건물은 더 확대하면 표시됩니다</p>
      ) : (
        <>
          <p>건물 © 국토교통부·브이월드 · 일부 높이는 층수로 추정</p>
          {fetchedAt && <p>건물 조회: {new Date(fetchedAt).toLocaleString("ko-KR")}</p>}
          {incomplete && (
            <p>
              일부 건물 정보를 불러오지 못했습니다{" "}
              <button className="pointer-events-auto underline" onClick={onRetry}>재시도</button>
            </p>
          )}
        </>
      )}
    </div>
  );
}
