import { readFileSync } from "node:fs";
import { render, screen, waitFor } from "@testing-library/react";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTurnover } from "@/components/world/useTurnover";
import { DataProvider } from "@/lib/data/DataProvider";
import type { RegionCode } from "@/lib/geo/regions";
import { useYear, YearProvider } from "@/lib/history/YearProvider";
import { HISTORY_URL, serveData } from "./serveData";

/** The yearly file waits until `release` is called, then answers or fails. */
let release: () => void;
let fail = false;
let requests: string[];
beforeEach(() => {
  fail = false;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  requests = serveData({
    [HISTORY_URL]: async () => {
      await gate;
      return fail ? new Response("", { status: 500 }) : new Response(readFileSync(`public${HISTORY_URL}`));
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

interface Props { indicator?: string; region?: RegionCode | null; shown?: boolean; load?: boolean }
function Lights({ indicator = "students_total", region = null, shown = true, load = true }: Props) {
  const { years } = useYear();
  const turnover = useTurnover(indicator, region, { shown, load });
  return <output>{years.length ? JSON.stringify(turnover) : "opening"}</output>;
}
const said = () => JSON.parse(screen.getByRole("status").textContent!) as ReturnType<typeof useTurnover>;
async function open(props: Props = {}, searchParams = "") {
  const tree = (now: Props) => <DataProvider><YearProvider><Lights {...now} /></YearProvider></DataProvider>;
  const { rerender } = render(tree(props), { wrapper: withNuqsTestingAdapter({ searchParams, hasMemory: true }) });
  await waitFor(() => expect(screen.getByRole("status")).not.toHaveTextContent("opening"));
  return (next: Props) => rerender(tree(next));
}

describe("꺼진 빛과 켜진 빛", () => {
  it("says from the start that the numbers will come, and loads them only when it may", async () => {
    const change = await open({ load: false });
    expect(said()).toEqual({ place: "전북 전체", since: 2022, counts: null });
    expect(requests).not.toContain(HISTORY_URL);

    change({ load: true });
    expect(said()).toEqual({ place: "전북 전체", since: 2022, counts: null });
    release();
    await waitFor(() => expect(said()).toEqual({ place: "전북 전체", since: 2022, counts: { gone: 31183, come: 7377 } }));
  });

  it("gives up its place when the yearly file does not come", async () => {
    fail = true;
    await open();
    expect(said()).toMatchObject({ counts: null });
    release();
    await waitFor(() => expect(said()).toBeNull());
  });

  it("has nothing to say about other marks, other indicators and the first survey", async () => {
    release();
    const change = await open({ shown: false });
    expect(said()).toBeNull();
    change({ indicator: "classes_total" });
    expect(said()).toBeNull();
    change({ region: "52110" });
    await waitFor(() => expect(said()).toMatchObject({ place: "전주시", counts: { gone: expect.any(Number) as number } }));
  });

  it("is silent on the first survey, which has nothing before it", async () => {
    release();
    await open({}, "?year=2022");
    await waitFor(() => expect(requests).toContain(HISTORY_URL));
    await waitFor(() => expect(said()).toBeNull());
  });
});
