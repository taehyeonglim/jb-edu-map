import { Fragment, ViewTransition } from "react";
import Link from "next/link";

import { nameWords } from "@/lib/sheet/wording";

/** The same name for a link and for the title it leads to: the browser moves one into the other. */
const nameOf = (path: string) => `sheet${path.replaceAll("/", "-")}`;

export default function SheetTitle({ path, name }: { path: string; name: string }) {
  return (
    <ViewTransition name={nameOf(path)} share="sheet-move" default="none">
      <h1>{nameWords(name).map((word, i) => <Fragment key={word}>{i > 0 && <wbr />}{word}</Fragment>)}</h1>
    </ViewTransition>
  );
}

export function SheetLink({ path, name, prefetch }: { path: string; name: string; prefetch?: false }) {
  return (
    <ViewTransition name={nameOf(path)} share="sheet-move" default="none">
      <Link href={path} prefetch={prefetch}>{name}</Link>
    </ViewTransition>
  );
}
