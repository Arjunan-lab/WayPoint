import { it, expect, describe } from "vitest";
import {
  band,
  dateField,
  instant,
  truckAt,
  duration,
  bestWindow,
  type Plan,
} from "./model";
import { intensity } from "./heat";

describe("Journey clock", () => {
  it("round-trips local departures with daylight saving", () => {
    for (const date of ["2026-12-16T15:30", "2026-07-03T08:00"]) {
      const ts = instant(date, "America/Chicago");
      expect(dateField(Date.parse(ts) / 1000, "America/Chicago")).toBe(date);
    }
    expect(instant("2026-07-03T08:00", "America/Chicago")).toBe(
      "2026-07-03T13:00:00.000Z",
    );
    expect(() => instant("2026-03-08T02:30", "America/Chicago")).toThrow();
  });
  it("interpolates elapsed road time and clamps at arrival", () => {
    const path: [number, number, number, number][] = [
      [0, 0, 0, 0],
      [1, 1, 10, 800],
      [2, 1, 20, 1000],
    ];
    expect(truckAt(path, 400)).toEqual([0.5, 0.5, 5, 400]);
    expect(truckAt(path, 900)).toEqual([1.5, 1, 15, 900]);
    expect(truckAt(path, 1100)).toEqual(path[2]);
    expect(duration(3599)).toEqual("1h 00m");
  });
});
describe("Weather previews", () => {
  it("uses strict cargo breakpoints", () => {
    expect([0, 30000, 30001, 40000, 40001].map(band)).toEqual([0, 0, 1, 1, 2]);
    expect(intensity([48, 0, 0], "Wind", 30000)).toBeLessThan(4);
    expect(intensity([48, 0, 0], "Wind", 30001)).toBe(4);
    expect(intensity([35, 0, 0], "Wind", 40001)).toBe(3);
  });
  it("distinguishes missing from calm", () => {
    expect(intensity(null, "Rain", 0)).toBe(-1);
    expect(intensity([0, 0, 0], "Weather risk", 0)).toBe(0);
  });
  it("chooses the lowest-exposure eligible 30-minute window", () => {
    const scenarios = [0, 15, 30, 60].map((delay, i) => ({
      delay,
      bands: [
        {
          scores: [
            {
              eligible: i !== 0,
              miles: [0, 0, 0, [0, 0, 2, 1][i]],
              average: 1,
            },
          ],
        },
      ],
    }));
    expect(bestWindow({ scenarios } as unknown as Plan, 0, 0)?.delay).toBe(60);
  });
});
