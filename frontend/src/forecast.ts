type Row = { hourly: Record<string, (number | null)[]> };
const cache = new Map<string, { time: number; rows: Row["hourly"][] }>();
const unavailable =
  "Could not load Open-Meteo forecasts. Retry or open the demo.";

async function loadBatch(query: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(25000);
  const result = await fetch(
    "https://api.open-meteo.com/v1/forecast?" + query,
    {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    },
  ).catch((error) => {
    if (signal?.aborted) throw error;
    throw Error(unavailable);
  });
  if (result.status === 429)
    throw Error("Open-Meteo reached its request limit. Try again later.");
  if (!result.ok) throw Error(unavailable);
  const data: Row | Row[] = await result.json();
  const batch = Array.isArray(data) ? data : [data];
  if (
    batch.length !==
      new URLSearchParams(query).get("latitude")?.split(",").length ||
    batch.some((item) => !item?.hourly)
  )
    throw Error(unavailable);
  return batch.map((item) => item.hourly);
}

export async function forecast(
  queries: string[],
  refresh: boolean,
  signal?: AbortSignal,
) {
  const rows: Row["hourly"][] = [];
  // Preserve the order of the coordinates and stop on the first failed batch.
  for (const query of queries) {
    signal?.throwIfAborted();
    let batch = cache.get(query);
    if (!batch || refresh || Date.now() - batch.time >= 900000) {
      batch = { time: Date.now(), rows: await loadBatch(query, signal) };
      if (cache.size >= 24) cache.delete(cache.keys().next().value!);
      cache.set(query, batch);
    }
    rows.push(...batch.rows);
  }
  return { queries, rows };
}
