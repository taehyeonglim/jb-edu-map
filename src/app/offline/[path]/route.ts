import { createSerwistRoute } from "@serwist/turbopack";

/** The service worker, with the list of the files that make up one whole copy of the app. Made once, by the build. */
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: "src/lib/offline/worker.ts",
  useNativeEsbuild: true,
  esbuildOptions: { sourcemap: false },
  globPatterns: [".next/static/chunks/**/*.{js,css}", "public/{data,world}/**/*"],
  // Every device would download it for a sharper look at the hills. The map does without it.
  globIgnores: ["public/world/relief-fine.avif"],
  // The page depends on the settings of the build too, so every build has its own.
  additionalPrecacheEntries: [{ url: "/", revision: crypto.randomUUID() }],
});
