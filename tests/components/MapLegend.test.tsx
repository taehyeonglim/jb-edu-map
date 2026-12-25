import { readFileSync } from "node:fs";
import { cleanup, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import MapLegend from "@/components/map/MapLegend";
import { loadBundle } from "@/lib/data/load";
import type { DataBundle } from "@/lib/data/types";
import { buildIssueModel } from "@/lib/issues/model";
import { issueById } from "@/lib/issues/registry";
import type { EducationIssuesFile } from "@/lib/issues/types";
import { onPaper } from "@/lib/legend";
import { buildMapMetric } from "@/lib/mapMetrics";
import { schoolChartMetric } from "@/lib/schools/chart";

const facts = JSON.parse(readFileSync("public/data/education-issues.json", "utf8")) as EducationIssuesFile;
let bundle: DataBundle;
beforeAll(async () => { bundle = await loadBundle(async (url) => new Response(readFileSync(`public${url}`, "utf8"))); });

function show(props: Partial<Parameters<typeof MapLegend>[0]>, issue?: [id: string, metric: string]) {
  const model = issue ? buildIssueModel(bundle, facts, issueById(issue[0])!, issue[1]) : null;
  render(
    <MapLegend
      metric={buildMapMetric(bundle, "students_total", model, facts)}
      chartMetric={schoolChartMetric("students_total", issue?.[1], facts)}
      raised={null} plates={false} turnover={null} scene="city" schoolChart="auto" years={[2022, 2026]} issue={!!issue} zoom={9}
      density={false} densityUnavailable={false} columnsVisible={false} contextSchools={false} schoolSelected={false}
      {...props}
    />,
  );
  return screen.getByTestId("metric-legend");
}

describe("범례", () => {
  it("빛 하나가 몇 명인지 적고, 높이는 빛 막대로 견준다", () => {
    const legend = show({ raised: "lights" });
    expect(legend).toHaveTextContent("빛 하나 = 학생 1명");
    expect(screen.getByTestId("metric-size-legend")).toHaveTextContent("1,704명");
    // One colour for everyone: classes of values would describe nothing on the map.
    expect(legend).not.toHaveTextContent("341–681명");
  });

  it("빛 색이 학교 규모를 뜻할 때도 빛 하나가 몇 명인지 적는다", () => {
    const legend = show({ raised: "lights" }, ["school-size", "school-size"]);
    expect(legend).toHaveTextContent("빛 하나 = 학생 1명");
    expect(legend).toHaveTextContent("61~999명");
  });

  it("시군을 증감률로 칠한 작은학교 지도에는 그 색이 뜻하는 값도 적는다", () => {
    const legend = show({ raised: "lights" }, ["regional-sustainability", "decline-small"]);
    expect(legend).toHaveTextContent("빛 하나 = 학생 1명");
    for (const change of ["-19.9%", "0.0%", "+19.9%"]) expect(legend).toHaveTextContent(change);
  });

  it("특수학급 빛에 들어 있는 학생만 적는다", () => {
    const legend = show({ raised: "lights" }, ["special-education", "special-students"]);
    expect(legend).toHaveTextContent("빛 하나 = 특수학급 학생 1명");
  });

  it("꺼진 빛과 켜진 빛을 둘 다 적는다", () => {
    show({ raised: "lights", turnover: { place: "전북 전체", since: 2022, counts: { gone: 31183, come: 7377 } } });
    expect(screen.getByTestId("light-turnover")).toHaveTextContent("2022년보다 꺼진 빛 31,183 · 켜진 빛 7,377");
    expect(screen.getByTestId("light-turnover")).not.toHaveClass("invisible");
  });

  // The map is fitted beside the legend, so a legend that grows a second later moves the map.
  it("그 수를 받는 동안에는 자리만 비워 둔다", () => {
    show({ raised: "lights", turnover: { place: "전북 전체", since: 2022, counts: null } });
    expect(screen.getByTestId("light-turnover")).toHaveClass("invisible");
  });

  it("시군 색은 지도에 보이는 대로 보여준다", () => {
    const swatches = (plates: boolean) => {
      const legend = show({ scene: plates ? "city" : "flat", plates }, ["regional-sustainability", "designation"]);
      const colours = within(legend).getAllByText(/지역$|지정 없음$/).map((label) => (label.previousElementSibling as HTMLElement).style.backgroundColor);
      cleanup();
      return colours;
    };
    const { legend } = buildIssueModel(bundle, facts, issueById("regional-sustainability")!, "designation");
    const css = (colour: readonly number[]) => `rgb(${colour.slice(0, 3).join(", ")})`;
    expect(swatches(true)).toEqual(legend.map(({ color }) => css(color)));
    // On the flat map the night shines through.
    expect(swatches(false)).toEqual(legend.map(({ color }) => css(onPaper(color))));
  });

  it("빛이 없는 지도에서는 빛을 말하지 않는다", () => {
    expect(show({})).not.toHaveTextContent("빛");
  });
});
