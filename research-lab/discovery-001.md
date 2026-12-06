# MOL-DISCOVERY-001 — 2026-12-06

Status: static discovery completed for the initial scope; qualification pending. No engine code changed, no new test executed, no upstream submission.

## Immutable reference

Upstream master: fa0d097489b12414edc2809e735a5d0ead2b3867. Fork master matched at foundation. Latest GitHub release endpoint returned v5.13.0 (2026-10-04): https://github.com/molstar/molstar/releases/tag/v5.13.0. Do not equate v6 master to the deployed viewer. Design and checklist: [.v6/designs/summary.md](../.v6/designs/summary.md), [.v6/plans/checklist.md](../.v6/plans/checklist.md), [.v6/plans/workspace-usage.md](../.v6/plans/workspace-usage.md). Alex owns rendering-backend work per summary; respect existing ownership.

## Static inventory

Recursive Git tree returned 10,247 entries, not truncated. Blob counts and test-file counts (only .test.ts/.test.tsx under _test directories; not test cases or coverage):

| Group | Blobs | Test files |
| --- | ---: | ---: |
| core | 499 | 159 |
| io | 162 | 40 |
| model | 401 | 99 |
| graphics | 965 | 201 |
| plugin | 569 | 179 |
| mvs | 122 | 36 |
| query-language | 60 | 9 |
| extensions | 614 | 69 |
| seq | 1671 | 594 |
| struct | 841 | 263 |
| ui | 681 | 162 |

Total test files counted: 1811. Dependency direction plugin -> graphics -> model -> io -> core. Explicit registries, package-owned dependencies, NodeNext .js relative imports, public subpaths. Read package specs and AGENTS.md before modifying. New user-facing v6 changes need separate .v6/changelogs entries; public API changes require discussion.

## Reuse map

- pnpm test:unit, test:medium, test:heavy; tag rules in root AGENTS.md. Native GL and Dawn opt-in locally; Dawn required in official CI.
- scripts/benchmark.mjs: sequential Playwright cases, warmup/repetitions, JSON output/comparison, GPU timings, CPU/heap/trace profiles, backend toggles and images. Reuse rather than build another benchmark runner.
- .github/workflows/visual-tests.yml: Chromium WebGL/WebGPU parity, software Mesa, required backend checks, failed-case images. Not physical GPU performance evidence.
- test-harness: timing, allocation, scaling and heap guards.
- smoke/: packed consumer checks, workspace/registry checks and full declaration gate.
- No explicit external AI contribution policy located in root README, AGENTS.md, PR template, filename inventory or issue search. AGENTS.md supports agent work but is not blanket permission for AI-authored upstream PRs. Verify maintainer expectations before submission.

## Upstream overlap screening

14 open PRs returned by REST query, including #2091 Safari, #2083 SSAO, #2065 open-mesh caps, #1950 cartoon normals, #1780 DPOIT, #1303 SSAO and #833 cylinder clipping. Not proof against unindexed or future work.
- #1145 CSP: collaborator linked merged PR #1922. Do not duplicate; residual browser CSP audit only if needed.
- #1944 PDB caps: maintainer linked merged #1947. Do not duplicate; only consider a remaining reproducible case.
- #2090 unit cell/atom size after 5.6.1: open, no assignee/comment returned; user supplies CodeSandbox. Candidate: reproduce against exact 5.6.1 and 5.13.0 first, distinguish API change from regression, then assess v6 separately. Not reproduced.
- #1077 headless-gl: broad architectural topic with maintainer involvement. Defer pending existing native/WebGPU plans.
- #1952 SMAA dim silhouette artifacts: candidate visual investigation; review existing visual tests and current work.
- #1954 direct-volume marking: defer until semantic requirements understood.
- #2077 overlapping ligand spurious bonds and #1837 bond thresholds: domain-sensitive, defer pending scientific references and maintainer guidance.

## CI baseline — two separate observed failures

Source: https://github.com/molstar/molstar/actions/runs/47576214429/job/145850010014

Dawn lane: 2716 passed, 1 failed, 13 skipped, 1 unhandled error. Eight other Build jobs succeeded.
A. packages/plugin/headless/src/_test/webgpu-update-hold.test.ts:65, expect(drawn).toBe(drawnBefore): expected 4, received 6. Prior pending.trackedCount > 0 and skippedDraws equality assertions passed. Fixture is 16 synthetic CA atoms, 32x32 context, changes spacefill color from element-symbol to uniform; didDraw events counted. This does not yet establish a missing draw or incorrect scientific output. Inspect autonomous ticks, notification semantics, pending scope and bounded hold expiry.
B. packages/plugin/headless/src/_test/webgpu-lazy-storage.test.ts: worker SIGABRT during started state; one unhandled Vitest pool error. Separate from A until evidence links them. Test creates native device, checks deferred storage, resize and zero-initialized texture readback. Cause unknown; do not assume OOM or a Dawn defect.

Canvas source around lines 1854–1935: holdFrames releases after promise settles or limit; holdFramesWhileCompiling tracks already-requested work; draw rejects while propsPreparing/commitHolding positive. Candidate hypotheses only: hold timing, pending membership, autonomous render notifications, native worker lifetime. No assertion weakening or arbitrary timeout increase.

## Next: MOL-QUALIFICATION-002

1. Fork Actions endpoint for node.yml still 404. Connector has no enable/dispatch operation. Owner may need to enable Actions in the fork UI. Do not run upstream jobs or enable all inherited schedules blindly.
2. Inherited docs.yml can deploy to molstar/docs on master push using DOCS_DEPLOY_KEY; never add that secret or trigger deployment. Visual and heavy workflows are nightly/on-demand/labeled. Build job is push master/PR master/manual. Keep master pristine; use isolated qualification branch and bounded targeted workflow, after permissions check. No paid runners.
3. Reproduce A and B separately with pinned baseline, same Node22, pnpm 12.15.0, Dawn/Mesa/Xvfb and MOLSTAR_REQUIRE_WEBGPU=1; log environment, exact SHA, exit status, test results and process signals. First one worker, then original two-worker context if isolated results differ. Preserve original assertions and required backend. Compare with upstream updates before writing any patch. Record raw logs and distinguish test execution from static analysis.
4. Only after reproducible evidence, investigate cause and propose a minimal change; if neither reproduces, record inconclusive rather than claim fix. Parallel low-cost candidate: #2090 reproduction on v5 releases.

No additional spending, no local PC use, no new engine code and no upstream write in this mission.
