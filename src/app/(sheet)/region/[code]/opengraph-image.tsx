import { notFound } from "next/navigation";

import { pictureLabel, pictureOutline } from "@/lib/sheet/picture";
import { PREVIEW, previewImage } from "@/lib/sheet/preview";
import { regionSheet } from "@/lib/sheet/region";

export const { size, alt } = PREVIEW;
export const contentType = "image/png";
export const dynamic = "force-static";
export const generateStaticParams = () => [];

export default async function RegionPreview({ params }: { params: Promise<{ code: string }> }) {
  const sheet = regionSheet((await params).code);
  if (!sheet) notFound();
  // The first sentence of the page has a second one behind it: too much for a picture this small.
  const [now] = sheet.lead[0].split(/(?<=\.) /);
  return previewImage({ name: sheet.name, lead: [now, sheet.lead[1]], place: pictureLabel(sheet.code), outline: pictureOutline(sheet.code) });
}
