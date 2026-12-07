# Svelte baseline (before the Solid port)

Recorded 2026-12-07 on dev @ 9defbf0, the production build, 1200-item seeded account
(`web/scripts/perf/seed.mjs`), 10 runs per scenario, local Supabase.

- `svelte-base-mid.json`: profile mid (4x CPU, Fast 4G). The reference for every Solid slice.
- `svelte-aa-mid.json`: the same build run again straight after. `aa-noise-mid.md` compares the two: that spread is
  the noise band a Solid slice is allowed on top of the Svelte number.
- `svelte-base-low.json`: profile low (6x CPU, Slow 4G).

Machine: AMD Ryzen 5 3600X 6-Core Processor, 12 threads, 32 GB, win32 10.0.26320. Node 24.22.3.

Noise seen at 10 runs: load metrics within about 1-5 %. Tab timings (ready/latency, tbt) up to about 13 %.
Frame-gap metrics (p95, max, stutters) swing 20-65 %: gate those on a median over more runs, not one comparison.
Run the Svelte side again right beside every Solid bench: the machine drifts over an hour.
