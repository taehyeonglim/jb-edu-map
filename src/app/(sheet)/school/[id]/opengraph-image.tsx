import { notFound } from "next/navigation";

import { pictureSpot } from "@/lib/sheet/picture";
import { PREVIEW, previewImage } from "@/lib/sheet/preview";
import { schoolSheet } from "@/lib/sheet/school";

export const { size, alt } = PREVIEW;
export const contentType = "image/png";
/** Made when a link is first shared, then kept, like the page. */
export const dynamic = "force-static";
export const generateStaticParams = () => [];

export default async function SchoolPreview({ params }: { params: Promise<{ id: string }> }) {
  const sheet = schoolSheet((await params).id);
  if (!sheet) notFound();
  return previewImage({ name: sheet.name, lead: sheet.lead, place: pictureSpot(sheet.spot) });
}
