The A3 volume is not a file: `scripts/bench.ts` writes it, and the loader runs it with
`EVENTS_PER_MONTH=10000000` and no `SKIP_SEED`. On the production twin the frozen harness
`perf-bench-threads.sh` seeds and measures the same thing against `tallyo_bench_h7`; do not reseed
that database, because the checks compare checksums against it.
