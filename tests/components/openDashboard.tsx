import { act, render, screen } from "@testing-library/react";
import { withNuqsTestingAdapter, type UrlUpdateEvent } from "nuqs/adapters/testing";
import type { ComponentProps } from "react";
import { vi } from "vitest";

import Dashboard from "@/components/Dashboard";
import { serveData } from "./serveData";

/** Stands in for what jsdom lacks. Without a WebGL context the app shows its table in the place of the map. */
export function stubBrowser({ phone = false } = {}) {
  serveData();
  vi.stubGlobal("matchMedia", (media: string) => ({ matches: phone && media.includes("max-width"), media, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  HTMLElement.prototype.scrollIntoView ??= () => {};
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
    this.querySelector<HTMLElement>("input, button")?.focus();
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
}

/** The whole app with its real data, opened at an address. */
export async function openDashboard(searchParams: string, props: ComponentProps<typeof Dashboard> = {}) {
  let address = new URLSearchParams(searchParams);
  const updates: UrlUpdateEvent[] = [];
  render(<Dashboard {...props} />, {
    wrapper: withNuqsTestingAdapter({ searchParams, hasMemory: true, onUrlUpdate: (event) => { address = event.searchParams; updates.push(event); } }),
  });
  await screen.findByRole("main");
  await act(async () => {}); // until it also listens to the keys
  updates.length = 0;
  return { address: () => address, updates };
}
