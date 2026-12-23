import Link from "next/link";

import { SITE_TITLE } from "@/lib/site";
import "@/components/sheet/sheet.css";

/** Pages to read and to pass on, one for every school and every 시군. */
export default function SheetLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="sheet">
      {/* The map is a large program: it loads when somebody goes there, not while they read. */}
      <header className="sheet-top"><Link href="/" prefetch={false}>{SITE_TITLE}</Link></header>
      <main>{children}</main>
    </div>
  );
}
