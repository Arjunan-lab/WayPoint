# WAYPOINT walkthrough

A seven-minute recording plan for the demo trip. Use **Planner guide → Reset to demo trip** before starting. Verify that the header says **Demo trip**, the load is 32,000 lb and Compare shows 25 mi spacing. All demo times are Chicago local time.

| Time | Show | Point to make |
|---|---|---|
| 0:00–0:35 | Three routes on the map | A driver wants to know where the truck and a storm will meet, and whether a delay will change the route choice. This scenario uses recorded road paths with simulated weather. |
| 0:35–1:20 | New trip form, then return to the demo | Show the location search, selected time zone, departure, cargo and three possible spacing settings. Explain the distinction between road estimates and truck-specific routing. |
| 1:20–2:00 | Open **Compare**, then **Why this route?** | A is fastest but has 50 No Travel miles. B and C both avoid severe conditions. B has 50 high-risk miles versus 100 on C, so B wins before time is used. |
| 2:00–2:50 | Open B's 21 checkpoints and choose mile 250 | Show ETA, wind, rain, snow and the risk reason. Explain why the end sections on the distance strip can be narrower. Close the detail, then fit all routes. |
| 2:50–3:45 | Forecast, then Driver view | Scrub the weather layer through the day, switch to wind, then return to Weather risk. The dots keep their ETA ratings. Start Driver view. Point out the illustrative windshield and map inset. Switch to 3D map, change speed, jump to the next hazard and return to Map view. |
| 3:45–4:35 | Click the load value and enter 30,000, then 30,001 | Open Compare after each load change to show Route A. The heavier load crosses a strict threshold. Restore 32,000 lb. |
| 4:35–5:30 | Select B, then open Trip analysis → Delay resilience | Show the 15, 30 and 60 minute comparisons. At +30 minutes, B has a No Travel interval near mile 250 and C wins. The scheduled recommendation remains B. |
| 5:30–6:10 | Departure times → Route A | Compare later departures. Replan a later eligible time and show the refreshed trip. The comparison holds travel time fixed until replanning. |
| 6:10–7:00 | Source tree and test output | Explain provider adapters, cumulative ETA, the risk policy, weather batching, cache reuse and the separate heatmap grid. Show the Python and TypeScript tests. |

If you demonstrate a live trip, use current conditions from the app. A live forecast may be entirely low risk. The demo can be reset at any time from the guide.
