import { useId, type ReactNode } from "react";

export default function SheetSection({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="sheet-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {note && <p className="sheet-note">{note}</p>}
      {children}
    </section>
  );
}
