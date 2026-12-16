import { describe, it, expect } from "vitest";
import { compass, driveFrame, headingDelta, heading } from "./drive";
import { truckAt, type Route } from "./model";
const route: Route = {
  name: "Test",
  id: "B",
  points: [],
  length: 20,
  seconds: 1440,
  nodes: [
    [0, 0, 0, 0],
    [0, 0.14, 10, 720],
    [0.14, 0.14, 20, 1440],
  ],
};
describe("First-person route playback", () => {
  it("turns from north to east with the recorded route", () => {
    expect(compass(heading(route.nodes, 2))).toBe("N");
    expect(compass(heading(route.nodes, 10))).toBe("NE");
    expect(compass(heading(route.nodes, 18))).toBe("E");
  });
  it("takes the short turn through north", () => {
    expect(headingDelta(358, 3)).toBe(5);
    expect(headingDelta(3, 358)).toBe(-5);
    expect(compass(359.99)).toBe("N");
  });
  it("projects the road from the driver's lane and follows the right turn", () => {
    const frame = driveFrame(route, truckAt(route.nodes, 300));
    expect(frame.center(0)).toBe(0);
    expect(frame.center(75)).toBeGreaterThan(0);
    expect(frame.mph).toBe(50);
    const reverse: Route = {
      ...route,
      nodes: route.nodes.map(([x, y, m, t]) => [-x, y, m, t]),
    };
    expect(
      driveFrame(reverse, truckAt(reverse.nodes, 300)).center(75),
    ).toBeLessThan(0);
  });
  it("replays identical scenery and steering at identical route time", () => {
    const scene = (t: number) => driveFrame(route, truckAt(route.nodes, t));
    expect(scene(700).distance).toBeGreaterThan(scene(200).distance);
    const before = scene(700);
    const later = scene(1300);
    const replay = scene(700);
    expect(later.center(60)).not.toBe(before.center(60));
    expect(replay.center(60)).toBe(before.center(60));
    expect(scene(700).distance).toBeCloseTo((6 * 700) / 72);
  });
  it("stops at arrival and keeps the final heading", () => {
    const arrived = driveFrame(route, truckAt(route.nodes, 3000));
    expect(arrived.distance).toBe(route.length * 6);
    expect(arrived.mph).toBe(0);
    expect(arrived.bearing).toBeCloseTo(90);
    expect(arrived.center(125)).toBeCloseTo(0);
  });
});
