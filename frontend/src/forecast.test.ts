import { afterEach, expect, it, vi } from "vitest";
import { getPlan, sample } from "./model";
import { forecast } from "./forecast";

afterEach(() => vi.unstubAllGlobals());

it("loads public weather in order and returns just the hourly rows for scoring", async () => {
  const queries = ["latitude=1,2", "latitude=3"];
  const hourly = (n: number) => ({ hourly: { rain: [n] } });
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ weather_request: queries }))
    .mockResolvedValueOnce(Response.json([hourly(1), hourly(2)]))
    .mockResolvedValueOnce(Response.json(hourly(3)))
    .mockResolvedValueOnce(Response.json({ provider: "OSRM" }));
  vi.stubGlobal("fetch", send);
  const trip = { ...sample(), demo: false };
  const { plan } = await getPlan(trip, undefined, true);
  expect(plan.provider).toBe("OSRM");
  expect(send.mock.calls[1][0]).toBe(
    "https://api.open-meteo.com/v1/forecast?latitude=1,2",
  );
  expect(send.mock.calls[1][1].credentials).toBe("omit");
  expect(JSON.parse(send.mock.calls[3][1].body)).toMatchObject({
    client_weather: true,
    refresh: false,
    forecast: { queries, rows: [{ rain: [1] }, { rain: [2] }, { rain: [3] }] },
  });
  await forecast(queries, false);
  expect(send).toHaveBeenCalledTimes(4);
});

it("stops after a rate limit without replacing missing data", async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 429 }));
  vi.stubGlobal("fetch", send);
  await expect(forecast(["latitude=4", "latitude=5"], true)).rejects.toThrow(
    "request limit",
  );
  expect(send).toHaveBeenCalledTimes(1);
});

it("rejects incomplete batches before returning them for scoring", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValueOnce(Response.json([{ hourly: {} }])),
  );
  await expect(forecast(["latitude=4,5"], true)).rejects.toThrow("Open-Meteo");
});
