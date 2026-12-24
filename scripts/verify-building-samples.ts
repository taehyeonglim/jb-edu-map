/** Read-only upstream smoke check. Run: npx tsx scripts/verify-building-samples.ts */
import { fetchBuildingTile, type Ask } from "../src/lib/buildings/vworld";
try { process.loadEnvFile(".env.local"); } catch { /* CI env */ }
const key = process.env.NEXT_PUBLIC_VWORLD_KEY;
if (!key) throw new Error("NEXT_PUBLIC_VWORLD_KEY is required");
const domain = process.env.NEXT_PUBLIC_SITE_URL ?? "https://jb-edu-map.vercel.app";
/** Outside a browser the answer can be read without a frame. */
const ask: Ask = async (address, signal) => {
  const response = await fetch(address, { signal });
  if (!response.ok) throw new Error(`HTTP_${response.status}`);
  return response.text();
};
const samples: [string, number, number][] = [
  ["전주",127.148,35.824], ["군산",126.736,35.967], ["익산",126.957,35.948],
  ["정읍",126.856,35.57], ["남원",127.391,35.416], ["김제",126.882,35.804],
  ["완주",127.166,35.911], ["진안",127.425,35.791], ["무주",127.661,36.007],
  ["장수",127.522,35.648], ["임실",127.279,35.618], ["순창",127.137,35.374],
  ["고창",126.702,35.435], ["부안",126.733,35.731], ["선유도",126.411,35.811],
];
for (const [name,lng,lat] of samples) {
  const x = Math.floor((lng+180)/360*65536);
  const y = Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*65536);
  const start = Date.now();
  try {
    const tile = await fetchBuildingTile(x,y,{key,domain,ask});
    const counts = {provided:0,floors:0,missing:0};
    tile.features.forEach((f) => counts[f.properties.heightSource]++);
    console.log(JSON.stringify({name,x,y,count:tile.features.length,...counts,ms:Date.now()-start}));
  } catch (error) { console.log(JSON.stringify({name,x,y,error:(error as Error).message,ms:Date.now()-start})); process.exitCode=1; }
}
