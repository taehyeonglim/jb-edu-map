/**
 * Where a build puts the code and the fonts. On Vercel, Next.js adds a folder:
 * /_next/static/immutable/chunks/ in place of /_next/static/chunks/.
 */
export const CODE = ".next/static/**/chunks/**/*.{js,css}";
export const isFont = (address: string) => /\/_next\/static\/(immutable\/)?media\//.test(address);

/** Stops the build when the copy would have no scripts. Such a copy opens without a connection, but never shows the map. */
export function checkCode<File extends { url: string }>(files: File[]) {
  if (!files.some(({ url }) => url.endsWith(".js"))) throw new Error(`The offline copy has no scripts: no file matches ${CODE}`);
  return { manifest: files, warnings: [] };
}
