import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

import { loadBundle } from "@/lib/data/load";
import type { DataBundle } from "@/lib/data/types";
import { REGION_CODES } from "@/lib/geo/regions";
import { INDICATORS } from "@/lib/indicators/registry";
import { buildIssueModel } from "@/lib/issues/model";
import { PUBLISHED_ISSUES } from "@/lib/issues/registry";
import type { EducationIssuesFile } from "@/lib/issues/types";
import { legendOnMap, onPaper } from "@/lib/legend";
import { buildMapMetric } from "@/lib/mapMetrics";
import { valueMap } from "@/lib/stats";

let bundle: DataBundle, facts: EducationIssuesFile;
beforeAll(async () => {
  bundle = await loadBundle(async (url) => new Response(readFileSync(`public${url}`, "utf8")));
  facts = JSON.parse(readFileSync("public/data/education-issues.json", "utf8"));
});

/** Everything that colours whole 시군, with what each of them is worth, in words where the list beside the map has words. */
const regional = () => [
  ...INDICATORS.map(({ id }) => {
    const values = valueMap(bundle.indicators[id]);
    return { name: id, metric: buildMapMetric(bundle, id, null, facts), worth: (code: string) => ({ value: values.get(code) ?? null, text: "" }) };
  }),
  ...PUBLISHED_ISSUES.flatMap((issue) => issue.metrics.map((one) => {
    const model = buildIssueModel(bundle, facts, issue, one);
    return { name: one, metric: buildMapMetric(bundle, "students_total", model, facts), worth: (code: string) => model.regions.find((region) => region.code === code)! };
  })),
].filter(({ metric }) => metric.kind === "region" || metric.regionOverlay);
const isChange = ({ metric }: ReturnType<typeof regional>[number]) => /증감률/.test(metric.title);

describe("the legend of the 시군", () => {
  it("shows the flat map's own colours, and says of each 시군 what it is worth", () => {
    let looked = 0;
    // A change runs from one colour to another, so that its legend has only the ends and the middle.
    for (const { name, metric, worth } of regional().filter((one) => !isChange(one))) {
      const legend = legendOnMap(metric, false);
      for (const code of REGION_CODES) {
        const seen = onPaper(metric.regionColor(code)).join(), { value, text } = worth(code);
        const says = legend.filter(({ color }) => color.join() === seen).map(({ label }) => label);
        const fits = says.some((label) => {
          const [low, high = low] = [...label.matchAll(/\d[\d,.]*/g)].map(([number]) => Number(number.replaceAll(",", "")));
          return label === (value === null ? "자료 없음" : text) || (typeof value === "number" && value >= low - 0.06 && value <= high + 0.06);
        });
        expect(fits, `${name}: ${code} is worth ${value} and looks like [${says}]`).toBe(true);
        looked += 1;
      }
    }
    expect(looked).toBeGreaterThan(14 * 10);
  });

  it("has the colour of the 시군 that changed the most at its end", () => {
    const changes = regional().filter(isChange);
    expect(changes.length).toBeGreaterThanOrEqual(3);
    for (const { metric, worth } of changes) {
      const most = [...REGION_CODES].sort((a, b) => Number(worth(a).value) - Number(worth(b).value))[0];
      expect(legendOnMap(metric, false)[0].color).toEqual(onPaper(metric.regionColor(most)));
    }
  });

  it("has the full colours in the city scene, whose plates are solid", () => {
    for (const { metric } of regional()) expect(legendOnMap(metric, true)).toBe(metric.legend);
  });

  it("leaves the colours of schools alone", () => {
    const metric = buildMapMetric(bundle, "students_per_class", null, facts);
    expect(legendOnMap(metric, false)).toBe(metric.legend);
  });
});
