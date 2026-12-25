import type { Metadata } from "next";
import Link from "next/link";

import { SITE_TITLE } from "@/lib/site";
import "@/components/sheet/sheet.css";

export const metadata: Metadata = { title: `없는 주소 | ${SITE_TITLE}` };

export default function NotFound() {
  return (
    <div className="sheet">
      <header className="sheet-top"><Link href="/" prefetch={false}>{SITE_TITLE}</Link></header>
      <main className="sheet-lead">
        <h1>이 주소에는 아무것도 없습니다</h1>
        <p className="sheet-say">학교 이름이나 시군 이름은 지도에서 찾을 수 있습니다.</p>
        <Link className="sheet-go" href="/" prefetch={false}>지도에서 찾기</Link>
      </main>
    </div>
  );
}
