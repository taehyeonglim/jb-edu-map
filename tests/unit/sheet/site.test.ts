import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import SitePreview from "@/app/opengraph-image";
import { previewImage } from "@/lib/sheet/preview";
import { REGION_CODES } from "@/lib/geo/regions";
import { schoolSlugs } from "@/lib/sheet/school";
import { SITE_URL } from "@/lib/site";

describe("what search engines are told", () => {
  it("lists the map, every 시군 and every school once", () => {
    const urls = sitemap().map(({ url }) => url);
    expect(urls).toHaveLength(1 + REGION_CODES.length + schoolSlugs().length);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toEqual(expect.arrayContaining([SITE_URL, `${SITE_URL}/region/52110`, `${SITE_URL}/school/B000005959`, `${SITE_URL}/school/kedi-450061771`]));
    for (const url of urls) expect(url).not.toMatch(/%|:(?!\/\/)/);
  });

  it("points to that list, and keeps them out of what is not a page", () => {
    expect(robots()).toMatchObject({ sitemap: `${SITE_URL}/sitemap.xml`, rules: { userAgent: "*", allow: "/", disallow: "/api/" } });
  });
});

describe("the preview of a link", () => {
  afterEach(() => vi.unstubAllGlobals());
  const photo = readFileSync("src/components/sheet/province/province.jpg");

  it("is the picture alone when the letters cannot be fetched, rather than nothing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const response = await previewImage({ name: "전주초등학교", lead: ["학생 228명이 다닙니다.", "2022년보다 11명 많습니다."], place: { x: 850, y: 320 } });
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(Buffer.from(await response.arrayBuffer()).equals(photo)).toBe(true);
  });

  it("asks for nothing but the letters it writes", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { asked.push(decodeURIComponent(String(url))); throw new Error("offline"); }));
    await previewImage({ name: "전주시", lead: ["가", "나"], place: { x: 850, y: 320 }, outline: [[[0, 0], [10, 0], [10, 10]]] });
    const wanted = new Set(asked.flatMap((url) => {
      expect(url).toMatch(/^https:\/\/fonts\.googleapis\.com\/css2\?family=Noto\+Sans\+KR/);
      return [...url.split("&text=")[1]];
    }));
    for (const letter of "전주시가나") expect(wanted).toContain(letter);
    // The rest is the name of the map and the day of the survey, whatever the page is about.
    expect(wanted.size).toBeLessThan(40);
  });

  it("says for the map as a whole how many lights its picture shows", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { asked.push(decodeURIComponent(String(url))); throw new Error("offline"); }));
    expect((await SitePreview()).headers.get("content-type")).toBe("image/jpeg");
    for (const letter of "전북교육지도165,958명") expect(asked.join("")).toContain(letter);
  });

  it("has the size that messengers expect", async () => {
    const { width, height } = await sharp(photo).metadata();
    expect([width, height]).toEqual([1200, 630]);
  });
});
