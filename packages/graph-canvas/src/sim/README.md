# sim/

Force simulation (`force-sim.ts`, main-thread ForceSim) and the layout worker (`layout.worker.ts`) that takes over past `WORKER_MIN` nodes. Bundled per-app via `new Worker(new URL(...))`.
