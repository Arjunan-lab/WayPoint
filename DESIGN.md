# Interface notes

The revised dashboard uses the Achromatic ledger direction, seed 1865397773. The question on first opening the planner is which route to take and what conditions to expect. The map fills the workspace. One movable point on the blue line, a mileage-weighted weather strip and a single playback clock connect the views. The header and action buttons use neutral colors. Blue denotes the selected path. The weather scale retains its five functional risk colors. Geist carries the interface and IBM Plex Mono aligns numeric comparisons.

| View | Driver's question |
|---|---|
| Route planner | Which corridor best fits my departure and load? |
| New or edited trip | Which places, clock, cargo and spacing are being compared? |
| Checkpoint | What weather should I expect here at my ETA? |
| Compare routes | How do all three travel times and exposures differ? |
| Forecast and Journey | When will the truck meet a hazard? |
| Driver view | What conditions will the truck encounter as it moves? |
| 3D map | How does the selected route turn ahead? |
| Recommendation | Which factor decided between these routes? |
| Delay resilience | Would losing 15, 30 or 60 minutes change my choice? |
| Departure times | Could I reduce exposure by leaving later? |
| Saved trips | Which earlier inputs can I reuse? |

The first version showed three detailed routes at once. The revised trip card shows one route and leaves comparison, time windows and checkpoint tables available on demand. On narrow screens a compact bottom sheet can be expanded to change the load or inspect delay effects.

The driver's windshield is a perspective illustration based on route progress. It uses distance to locate road objects and elapsed trip time to determine truck position. The 3D map uses the supplied longitude and latitude path, a forward bearing, and a pitched map camera. Both share the checkpoint index, time and playback controls. See the README for the limits of the road and weather estimates.

The browser walkthrough exercised the demo, a live Chicago–Indianapolis request, route comparison, keyboard-accessible playback controls, a hazard jump, both cameras and mobile controls. Desktop, laptop, tablet and phone checks covered 1440 × 900, 1280 × 720, 768 × 940 and 390 × 844. A first review found a crowded inset credit, overlapping route labels and heavy overlay shadows. The second pass minimized the inset credit behind the attribution control, separated labels and softened the panel edges. The standalone inspector could not launch in this environment. Its layout probes were run inside the Chromium test harness.
