import { useId, type ReactNode } from "react";

import Words from "@/components/ui/Words";

export default function SheetSection({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="sheet-section" aria-labelledby={id}>
      <h2 id={id}><Words>{title}</Words></h2>
      {note && <p className="sheet-note">{typeof note === "string" ? <Words>{note}</Words> : note}</p>}
      {children}
    </section>
  );
}
