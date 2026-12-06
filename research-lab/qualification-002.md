# MOL-QUALIFICATION-002 — 2026-12-06

Status: isolated baseline 6/6 passed; combined lane failed with worker SIGABRT in a different file. No fix.

## Execution

- Fork Actions workflow endpoint node.yml now reports active (ID 442723647).
- Upstream and fork master were identical at fa0d097489b12414edc2809e735a5d0ead2b3867.
- Dedicated branch lab/qualification-002 starts from that SHA, with only a fork-specific workflow added.
- Workflow commit: 69a098bd455f9098257ac106096c35c6428d4fb9.
- Run: https://github.com/Addey34/molstar/actions/runs/47617791007 — in_progress at first observation.
- Source: https://github.com/Addey34/molstar/blob/69a098bd455f9098257ac106096c35c6428d4fb9/.github/workflows/lab-qualification-002.yml

The workflow checks out the exact unmodified baseline, uses Node 22, pnpm 12.15.0, frozen dependency installation, Mesa Vulkan, Xvfb, Dawn native binding, and MOLSTAR_REQUIRE_WEBGPU=1. It runs each of the two failing files independently three times with one worker. This deliberately differs from the original two-worker combined run. A pass in isolation does not falsify a concurrency-dependent failure.

## Boundaries

One GitHub-hosted standard public-repository job; 30-minute cap; each invocation has a 180-second outer timeout and 15-second kill grace. Read-only token, no credential persistence, no deployment, no paid runner, no secrets. Push trigger is restricted to this branch and workflow path, with explicit repository guard. Existing official workflows are unmodified. Activation of inherited scheduled workflows is not controlled by this new workflow; inspect fork settings separately. Node patch version, runner image and system packages are not fully pinned; record actual environment and do not claim identical execution environments.

Artifact retention 14 days. Collect baseline/environment, raw logs, per-attempt exit status and summary. Inspect logs for expected test count, skipped tests, assertion, worker crash or infrastructure failure; exit code alone is insufficient. A setup error or timeout is not reproduction. Verify all six intended invocations ran, distinguish runner-level cancellation and artifact upload failure, and read logs before qualifying.

## Decisions after evidence

- If assertion reproduces, investigate draw notification and hold/pending lifecycle with narrowly scoped instrumentation.
- If SIGABRT reproduces, isolate native device lifetime and texture/readback operations separately.
- If isolated tests pass, consider a bounded combined two-worker reproduction matching upstream before classifying.
- No changes to official tests or engine until evidence warrants them; no upstream write.

Master was verified unchanged after workflow commit. No local machine work or additional agent. No additional paid service intentionally used; final resource consumption and results not yet available.


## Evidence A — isolated run completed

Run 47617791007, job 145981784489: success. Raw logs confirm one intended test executed and passed per invocation, no skips reported in the six test summaries. Node 22.23.5, pnpm 12.15.0, runner image ubuntu26 20261129.15.1.

| Case | Attempt 1 | Attempt 2 | Attempt 3 |
| --- | ---: | ---: | ---: |
| webgpu-update-hold | 1922 ms | 565 ms | 585 ms |
| webgpu-lazy-storage | 76 ms | 77 ms | 79 ms |

These are reported individual test durations, not physical GPU benchmarks. Neither observed upstream failure reproduced in isolation. Artifact 15974162353 (4927 bytes): https://github.com/Addey34/molstar/actions/runs/47617791007/artifacts/15974162353. Logs and artifact metadata verified, artifact archive contents not independently unpacked.

## Evidence B — original combined lane

Upstream logs show same Node patch (22.23.5) and runner image version (20261129.15.1) as our isolated run. Upstream sampled system memory rose from 1716 MB to 10646 MB out of 15983 MB before dropping; this is total system usage, not proof of process leak or OOM. No causal link to either failure established.

Workflow revision d3d812b11c2f9da196e616189225fc7eb1c73fba launches the original three-directory test selection, PR mode, two workers, 180000 ms test/hook timeouts and verbose reporter, on the same baseline. Node pinned to observed patch. The wrapper records memory every five seconds, exit code and full combined logs; outer timeout 1200s, job cap 30 minutes. Environment still may differ in runner hardware, dependencies installed by system package manager, caches and scheduling. No test source changed. One run only, not a statistical qualification.

Run 47618011178: https://github.com/Addey34/molstar/actions/runs/47618011178 — in_progress at launch verification. Do not mark the baseline green or failures fixed until results are read. Master verified unchanged.


## Evidence B — completed

Run 47618011178, job 145982486876: failure. 305 files passed, 1 skipped; 2714 tests passed, 13 skipped, 1 unhandled error. Duration 257.87s. Both original named tests passed (update-hold 114ms; lazy-storage 42ms). Worker SIGABRT occurred instead during packages/graphics/src/gl/_test/webgl-data-pages.test.ts. Thus a worker-abort class of failure recurs under the combined lane, but not the same test and not necessarily the same root cause; original assertion did not reproduce. Do not mark baseline green or describe any test as repaired. Artifact 15974910030 (69381 bytes) uploaded: https://github.com/Addey34/molstar/actions/runs/47618011178/artifacts/15974910030. Logs and artifact metadata verified; archive memory.log not yet independently inspected. Next: isolate crash context and inspect native lifecycle and worker reuse before any patch. Candidate 003 is an independent CPU-only scientific probe.
