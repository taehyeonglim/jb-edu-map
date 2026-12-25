/** Covers the map once the browser has taken its GPU context away. */
export default function ContextLostNotice({ onReopen }: { onReopen: () => void }) {
  return (
    <div role="alert" className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-paper/90 text-center text-sm text-ink">
      <p>그래픽 컨텍스트가 끊겼습니다</p>
      <button type="button" onClick={onReopen} className="rounded bg-ink/5 px-3 py-1.5 hover:bg-ink/15">
        평면으로 다시 열기
      </button>
    </div>
  );
}
