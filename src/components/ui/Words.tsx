/**
 * A sentence whose numbers stay whole. Where 한글 words are kept together
 * (`word-break: keep-all`), Safari ends a line after the comma of 12,345.
 */
export default function Words({ children }: { children: string }) {
  return children.split(/(\d{1,3}(?:,\d{3})+)/).map((part, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{part}</span> : part));
}
