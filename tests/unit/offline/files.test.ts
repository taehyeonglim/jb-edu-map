import { matchesGlob } from "node:path";
import { describe, expect, it } from "vitest";

import { CODE, checkCode, isFont } from "@/lib/offline/files";

describe("the files of a build that the offline copy needs", () => {
  it.each(["", "immutable/"])("finds the code in .next/static/%schunks, on this computer and on Vercel", (folder) => {
    expect(matchesGlob(`.next/static/${folder}chunks/0a1b2c.js`, CODE)).toBe(true);
    expect(matchesGlob(`.next/static/${folder}chunks/0a1b2c.css`, CODE)).toBe(true);
    // Fonts are kept only when they have been shown.
    expect(matchesGlob(`.next/static/${folder}media/0a1b2c.woff2`, CODE)).toBe(false);
  });

  it.each(["", "immutable/"])("knows a font in /_next/static/%smedia", (folder) => {
    expect(isFont(`https://map.test/_next/static/${folder}media/0a1b2c.woff2`)).toBe(true);
    expect(isFont(`/_next/static/${folder}media/0a1b2c.woff2`)).toBe(true);
    expect(isFont(`/_next/static/${folder}chunks/0a1b2c.js`)).toBe(false);
  });

  it("stops a build whose copy would have no scripts", () => {
    const data = { url: "public/data/schools.json" }, script = { url: ".next/static/chunks/0a1b2c.js" };
    expect(() => checkCode([data])).toThrow(/offline/);
    expect(checkCode([data, script])).toEqual({ manifest: [data, script], warnings: [] });
  });
});
