// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type ChartSeries, LineChart } from "../src/Chart";

const DAY = 86400;
const series: ChartSeries[] = [
  { label: "Followers", hue: 1, points: [10, 20, 30].map((value, i) => ({ at: DAY * (i + 1), value })) },
];

beforeEach(() => {
  // happy-dom lays nothing out: the plot takes the chart's least width
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, width: 200 } as DOMRect);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("shows the hovered point's value beside it, and goes back to the chosen point on leaving", () => {
  const { container } = render(<LineChart series={series} mode="total" tz="UTC" />);
  const plot = container.querySelector(".chart-plot") as HTMLElement;
  const tip = () => container.querySelector(".chart-tip")?.textContent ?? null;
  const readout = () => container.querySelector(".chart-readout")?.textContent;
  expect(tip()).toBeNull();
  fireEvent.pointerMove(plot, { pointerType: "mouse", buttons: 0, clientX: 44 });
  expect(tip()).toMatch(/Followers 10$/);
  expect(readout()).toMatch(/Followers 10$/);
  fireEvent.pointerMove(plot, { pointerType: "mouse", buttons: 0, clientX: 116 });
  expect(tip()).toMatch(/Followers 20$/);
  // hovering is never announced
  expect(container.querySelector("[aria-live]")?.textContent).toBe("");
  fireEvent.pointerLeave(plot);
  expect(tip()).toBeNull();
  expect(readout()).toMatch(/Followers 30$/);
});

it("a finger's drag still moves the pick, without the hover box", () => {
  const { container } = render(<LineChart series={series} mode="total" tz="UTC" />);
  fireEvent.pointerMove(container.querySelector(".chart-plot") as HTMLElement, { pointerType: "touch", clientX: 44 });
  expect(container.querySelector(".chart-tip")).toBeNull();
  expect(container.querySelector(".chart-readout")?.textContent).toMatch(/Followers 10$/);
});
