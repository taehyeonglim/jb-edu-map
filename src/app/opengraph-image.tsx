import { formatInt } from "@/lib/format";
import { PICTURE } from "@/lib/sheet/picture";
import { PREVIEW, previewImage } from "@/lib/sheet/preview";
import { SITE_TITLE } from "@/lib/site";

export const { size, alt } = PREVIEW;
export const contentType = "image/png";

/** The map as a whole. Its lights were counted when the picture was taken. */
export default function SitePreview() {
  return previewImage({ name: SITE_TITLE, lead: [`학생 ${formatInt(PICTURE.lights)}명이`, "학교마다 빛으로 서 있습니다"] });
}
