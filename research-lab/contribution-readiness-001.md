# Mol* contribution readiness — 2026-12-07

Reference upstream commit: `a1748dced5c8643b5d4f22285d1543de0ba35408`. All candidates are independent of one another. Research branches and workflows are retained on the fork only; no new upstream issue, comment or PR is authorized. Await the response on molstar/molstar#2090 and establish the preferred contribution process before submitting.

## Candidate 1: CPU blob surface bounds

- Branch: `candidate/blob-cpu-bounds-043`, head `36fd6caaaca5012f6a99d7d0ed41a419b2b65a49`.
- Suggested title: Ensure CPU blob surface bounds enclose extracted mesh vertices.
- Problem: an atom-derived heuristic can underestimate a blob's generated surface; atom extrema are also unsafe for bounds transformed across instances.
- Change: preserve heuristic center and radius floor, expand radius to include actual vertices, discard invalid extrema metadata. Both CPU visual paths. No private constructor exports.
- Evidence: [043-F](https://github.com/Addey34/molstar/actions/runs/47753284405), 18 exact geometry digests and 6 original transformed violation rows reduced to zero; [043-G](https://github.com/Addey34/molstar/actions/runs/47754653780), 162 comparisons of bounds strategies. Original radius floor deliberately retained; culling tightness not claimed optimal.
- New standalone visual regression tests: [043-P](https://github.com/Addey34/molstar/actions/runs/47762299227), green: both unit and structure tests failed specifically on geometric confinement with original code and passed with candidate. [043-Q](https://github.com/Addey34/molstar/actions/runs/47763274673): both differential tests and all 37 related tests passed; graphics production typecheck passed. Biome required parentheses around the test angle expression, fixed on the current candidate. [043-Q R2](https://github.com/Addey34/molstar/actions/runs/47763466174) passed all gates on the exact formatted candidate, including the 37 related tests, targeted formatting/lint, changelog, export checks and graphics production TypeScript build. Changelog and source headers now included. Remaining: full project checks, update against current upstream if authorized.
- Draft PR description: The initial sphere is based on atomic bounds, but blob extraction can generate vertices beyond it. Use the actual CPU mesh vertices to expand the sphere and avoid carrying atom extrema into instance-bound calculations. The regression exercises both visual paths and repeated radius-offset changes.

## Candidate 2: temporal marking depth

- Branch: `candidate/marking-temporal-037-r5`, head `6cbf0cfb6944819108aa29a2fe814e743738e369`.
- Suggested title: Avoid reusing shifted scene depth when all objects are marked.
- Change: one condition in getSceneDepth, so all-marked shifted samples do not reuse an opaque depth image where there is nothing unmarked to occlude marking.
- Evidence: [037-R4](https://github.com/Addey34/molstar/actions/runs/47752092015); 12/12 interactive and full comparisons agree with an independent public-props control, vs original 4/12 interactive and 8/12 full.
- [037-R6](https://github.com/Addey34/molstar/actions/runs/47763290839): six focused policy regressions integrated into the candidate, original 5 pass / 1 expected fail, candidate 6/6; related suite 83/83; changed-file Biome, changelog Prettier, test exports and graphics production TypeScript build all pass. Tests call the existing private depth-selection method without GPU allocation; they complement but do not replace the visual oracle. Changelog and source headers included. Remaining: full project checks, review pipeline prewarm/asIfMarked and broader visual interactions; minimal standard visual regression if maintainers prefer it. No current upstream rebase yet.
- Draft PR description: With temporal jitter, scene depth can differ from the depth needed by marking. Where every object is marked, use the existing fallback path rather than reusing shifted depth. A public ghost-edge control provides a reference for the fully marked opaque scene.

## Candidate 3: bloom texel lattice

- Branch: `candidate/bloom-texel-lattice-044`, head `01231e221665039185902b1dcdcc2b4baf56c536`.
- Suggested title: Align tiled bloom sampling with the downsample texel lattice.
- Change: fixed pixel-space down/up sampling and context mapping across WebGL2 and WebGPU.
- Evidence: [044-F R2](https://github.com/Addey34/molstar/actions/runs/47754502290), 32/32 native tiled comparisons. [044-G](https://github.com/Addey34/molstar/actions/runs/47760093445), both backend jobs green, all 16 original repeat comparisons byte-identical; candidate native tiled 16/16. At 320x224, WebGL2 whole image byte-identical; WebGPU 20 and 2 pixels differ by one level only for long/short reach. Odd extents change full-frame images by up to 5 levels in either backend.
- Remaining: independent mathematical sampling oracle for odd-size full frames and bounds, production regression case, real GPU performance. Odd-size output change must be disclosed and justified, not treated as an automatic visual improvement.
- Draft PR description: Normalized resampling on rounded pyramid dimensions introduces tile-dependent sampling phases for odd image dimensions. Use a fixed factor-two texel lattice and consistent context mapping. Tests compare whole and tiled output over even/odd extents and two bloom reaches. Full-frame odd-size differences are expected from the changed lattice but require an independent correctness check.

## Candidate 4: WebGPU FXAA

- Branch: `candidate/fxaa-relative-sampling-045`, head `ec28f966946d97ae4c1f6e9d80718ee3eb4b3dac`.
- Suggested title: Preserve FXAA subpixel weights independently of tile origin.
- Change: pixel-space edge searches, explicit bounded texel interpolation and direct final relative blend. One WGSL file; no CAS modification.
- Evidence: [045-J](https://github.com/Addey34/molstar/actions/runs/47759979590), 12/12 native tiled comparisons vs original 5/12. For FXAA+CAS at 12 iterations, 275/257/93 divergent pixels reduced to 1/1/0 at limits 128/192/256. Cross-backend comparisons still fail (global CI red). [045-K](https://github.com/Addey34/molstar/actions/runs/47761853311) clean shader differential green for its native-only audit: 5/12 original to 12/12 candidate, all 12 original repeats byte-identical. Full-frame changes are not negligible everywhere: FXAA alone 47 pixels >1 level (max 35); with CAS 232 (max 35); with outline 117–118 (max 56–60). Seven cross-backend failures persist. Treat this candidate as blocked for submission until an independent full-frame correctness oracle and performance qualification, rather than assuming the differences are harmless.
- Remaining: independent regression in standard suite, full-frame comparison, hardware timing, parameter/viewport edge cases, cross-backend discrepancy investigation. No claim of global visual CI success.
- Draft PR description: FXAA sampling weights reconstructed from absolute pixel coordinates depend on the local coordinate magnitude. Preserve relative weights and sample the neighboring texel directly for the final one-axis blend. Native whole/tile coherence improves substantially, including downstream CAS amplification.

## Research only: GPU blob bounds

- Branch `lab/blob-gpu-bounds-043-o`, head `6f46810fdb25a6951432211238cc3ab515cfa177`.
- [043-K](https://github.com/Addey34/molstar/actions/runs/47757391656): real packed arena reduction, 18/18, max observed error 9.893e-6 Å.
- [043-L](https://github.com/Addey34/molstar/actions/runs/47758033071): same scalar from the existing count read, 4 bytes per surface.
- [043-M](https://github.com/Addey34/molstar/actions/runs/47758568226): superseded/destroyed completion tests.
- [043-O](https://github.com/Addey34/molstar/actions/runs/47760438825): both differential variants; 12 original configurations with local/cell violations, 8 world, 10 batch, zero candidate on all four levels. Tiny fixture uses direct GPU constructors, not normal public CPU/GPU selection.
- Do not extract production patch yet. Opt-in mode awaits extraction, changing latency semantics. Need a safe nonblocking initial bound, propagation of updated spheres through merged/grid culling, visibility regression, numerical error proof, hardware measurements and lifecycle coverage beyond current tests.

## Release gate

No candidate is marked READY_FOR_UPSTREAM yet. Freeze new exploration by default. Complete the remaining readiness gates, minimize tests and changes, rebase only with explicit verification of current upstream after the maintainer response. Keep proofs linked and distinguish native consistency from cross-backend parity. Do not equate passing a diagnostic audit with global green CI. No publication before the owner's authorization and contributor-process clarification.


## Full repository qualification checkpoint — 2026-12-07

Upstream master was checked again and still points to a1748dced5c8643b5d4f22285d1543de0ba35408. Its official [Build run](https://github.com/molstar/molstar/actions/runs/47741072545) completed with all nine jobs green. No rebase necessary at this checkpoint. Issue #2090 still has only the owner's existing comment.

Two independent fork-only lab branches reproduce the upstream node.yml Build jobs, with a branch-specific push trigger, read-only contents permission and checkout without persisted credentials. Each branch adds exactly one workflow file to its candidate, verified by comparison; candidate branches are unchanged.

| Candidate | Exact source head | Qualification commit | Run |
| --- | --- | --- | --- |
| CPU blob bounds | `36fd6caaaca5012f6a99d7d0ed41a419b2b65a49` | `fc1f9479defd384ef125d328363021260e94636d` | [47764083575](https://github.com/Addey34/molstar/actions/runs/47764083575) |
| Temporal marking | `6cbf0cfb6944819108aa29a2fe814e743738e369` | `67222f17b2ebdf925d2ed9dd5ccc2df4ec54d9f8` | [47764099289](https://github.com/Addey34/molstar/actions/runs/47764099289) |

Nine jobs each: global style and lint, four quick shards, medium native GL, Dawn WebGPU, full declarations, build including applications/distribution and package checks. No change to existing test commands or gates. This is the official Build suite, not the separate nightly heavy and visual-smoke suites. Both campaigns were launched and results are pending at this checkpoint. Do not mark the candidates globally qualified before all required jobs complete successfully. No new research campaigns until results are evaluated. Publication remains blocked pending maintainer response and owner authorization.


## Global gate failures — differential checkpoint

CPU global Build: 6/9 green, 2 failed, Dawn pending. Marking: 7/9 green, 1 failed, Dawn pending. Both passed global formatting/lint, build/distribution/workspace/package checks and full declarations. CPU quick shard 2 failed four tests in export-preview.test.ts (first error done is not a function, later stale preview/task/axes failures); 4352 passed, 1 expected fail, 327 skipped. Marking all four quick shards passed. Native GL CPU crop test failed at 1531 pixels vs allowed 48; marking 1CBS seam test failed at line 30 vs allowed 16. Both medium lanes otherwise report 1138 passed. No causal attribution or flakiness exemption yet; original upstream Build was green on a separate runner.

[Full gate failure differential 001](https://github.com/Addey34/molstar/actions/runs/47764730289), commit `9dca5d1ea7449c18c31de28034b009eaedabd02d`: two jobs (full quick shard 2, complete native image test file), each comparing original A, CPU, marking and original B on the same runner, using exact candidate source and regression files. Native file-only run cannot exclude cross-file effects. No relaxation of tolerances. Diagnostic audit success does not imply tests passed. Candidate branches unchanged. Global publication gate remains blocked pending causal diagnosis, remaining Dawn jobs and contributor-process clarification.


## Differential follow-up

CPU Dawn completed successfully (3038 passed, 13 skipped, 337 files passed, one skipped); full gate now 7/9, with quick shard 2 and native GL failed. Marking Dawn still active at the last check (7/9 green, one failed, one active).

Full gate differential 001 native-image job completed: original A, CPU, marking and original B each passed all seven native export image tests; three heavy cases skipped in each variant. Both failing medium-lane cases pass in this file-only comparison. This does not establish that the full-lane failures are flaky or independent of the candidates. The fixture explicitly builds a cartoon representation of 1CBS, not a blob surface, making a direct CPU blob-bound effect on this fixture unlikely. The viewer export-preview fixture uses a fake image pass and no real GPU; the first observed failure calls a promise resolver before it has been assigned by the task callback. This is a plausible asynchronous ordering problem, not yet a demonstrated cause or a fix.

[Full medium differential 002](https://github.com/Addey34/molstar/actions/runs/47765296394), commit `a1fe90e636d0744cc51c1ddb734d8882bbf7ca9a`, repeats the four variants on the complete native medium lane to retain cross-file interactions. The earlier preview-shard differential and marking Dawn remain active. No candidate changes, threshold relaxation, or global-green claim. The remaining work is diagnosis of these specific gates, not new feature research.

## Global gate differential and retry checkpoint — 2026-12-07

Both initial Build campaigns finished at 7/9 successful jobs. CPU Dawn passed (3038 tests); marking Dawn did not pass: 3041 passed, 13 skipped, one unhandled worker error, SIGABRT while running `packages/plugin/headless/src/_test/webgpu-particle-target-bounds.test.ts` (336 files passed, one skipped, one incomplete). No failed assertion in the marking policy tests is indicated by this error. The native abort is unexplained; neither memory exhaustion nor independence from the marking patch has been established.

Differential 001 finished successfully. All four variants passed the complete quick shard 2 without unexpected failures: original A 4356, CPU 4356, marking 4354, original B 4356 passed; each passed all 16 export-preview tests and all seven isolated native image tests. Shard membership differs between variants; raw test counts are not directly comparable. The original CPU preview failures are not reproduced, but an upstream race has not been causally proven.

A single retry of each of the original CPU quick shard 2 job (`146445116596`) and marking Dawn job (`146445167092`) was requested and accepted by GitHub, with unchanged source, workflow and assertions. The full native medium differential 002 remains the separate diagnostic for the two medium failures; do not duplicate that campaign while it is active. Preserve the first-attempt failures even if retries pass. If Dawn aborts again, compare the affected file on pinned upstream and marking with identical native dependencies, then expand to the full lane if required. No exemption or release readiness claim. Upstream master remains `a1748dced5c8643b5d4f22285d1543de0ba35408`; issue #2090 has no new reply. No new upstream submission or candidate source change.

## CPU quick retry passed — 2026-12-07

The second attempt of the exact CPU Build quick shard 2 (`146450946098`) passed: 4356 passed, one expected failure, 327 skipped, 435 files passed and 28 skipped; all 16 export-preview tests passed. CPU Build now 8/9 green, medium GL remains failed. The first-attempt failure remains recorded. No production code, test, workflow or threshold was changed to obtain this result.

Read-only review of the upstream source identifies a concrete ordering weakness in `packages/struct/viewer/src/_test/export-preview.test.ts`: the held-task test declares `let done!: () => void`, assigns it only inside the callback of `plugin.runTask`, and calls `done()` after a fixed delay without synchronizing callback entry. `runTaskOf` in `packages/struct/plugin/src/models/tasks.ts` registers a host task immediately and invokes work only after `import('./run-task.js').then(...)`. Consequently the held/stale state can be observed before the callback assigns the resolver. A test-only repair could allocate the gate promise and resolver synchronously before `runTask`, explicitly await a callback-start signal if needed, and always release/await/dispose in finally. This is a source-level ordering finding consistent with the first error; the exact CI failure has not been deterministically reproduced. No patch to this unrelated test in either candidate. WebGPU particle target bounds uses the worker-shared GPU context through `createWebGPUPlugin`; the SIGABRT does not by itself identify the triggering component. Continue the existing full medium differential and marking Dawn retry; no duplicate jobs launched in this checkpoint.

## Full native differential 002 passed — 2026-12-07

The complete native medium lane differential (run 47765296394, job 146448959863) finished successfully. All four variants (upstream A, CPU, marking, upstream B) independently recorded 1139 passed, 1209 skipped, 85 passed files, 56 skipped files, zero failures, exit 0. Across four runs: 4556 passing test executions. Both initially failing export tests passed in all variants. This strengthens the non-reproduction evidence but does not establish a deterministic cause or prove the candidates cannot contribute to intermittent failures. The same runner and sequential runs may share caches/environment; these are not four independent runner samples. A single retry of the exact CPU medium Build job (146450948471) was accepted by GitHub; marking Dawn retry remains active at last check, so do not initiate an overlapping retry on that run. Preserve first-attempt failure records. No source, threshold or candidate changes. Once Build gates pass, retain the submission hold and address Bloom's independent sampling oracle before FXAA; GPU blob work stays research-only.

## CPU Build recovered; Dawn diagnostic and Bloom oracle 044-H — 2026-12-07

The CPU exact Build medium retry passed; all 9 Build jobs are now green on the same qualification commit across attempts. Initial quick and native failures remain in the record. This is not a clean first-attempt pass or proof of root cause. Marking Dawn retry failed on a different issue: 3041 passed, 13 skipped, one failed assertion in webgpu-prepare-representation.test.ts, "hold the frames after a commit while what it added compiles, skipping no draw" (pending.isReady() already true rather than expected false). This source asserts an asynchronous compilation is still pending after the representation build; timing sensitivity is plausible, not proven. The original SIGABRT did not recur in the same form. A single medium GL retry was accepted. Dawn targeted differential 003 (branch lab/full-gate-dawn-differential-003, commit 14a3a53b51d206a90eee77ad5d31f358bd4e9ccb) runs each of the two failed files separately, original A/marking A/marking B/original B with pinned source and same runner/native dependencies, preserves exit codes and artifacts. Green workflow status alone will not mean all test invocations passed; inspect outputs. No third blind Dawn rerun.

Bloom candidate unchanged. Branch lab/bloom-oracle-044-h, commit 192e05ca618f80fd0611fcd35251924b55e86c71, contains executable research-lab/bloom-oracle-044-h.mjs, executed in a JavaScript runtime. Independent physical texel centers and tensor-product interpolation versus the normalized coordinate model: 3591 axis/level cases, 1851 original down and up mismatches each versus zero candidate; 44063 aligned right-edge context cases, 29417 original mismatches versus zero candidate; 102504 scalar kernel sample comparisons, max error 6.661338147750939e-16. No shader execution, GPU precision, complete pyramid output or partial viewport verification claimed. 1170 axis/level cases with round allocation have nominal cell coverage less than frame extent (e.g. 9 pixels / 4 rounds to 2 cells rather than ceil 3). This does not establish missing light contribution because filters overlap. General graphics effects spec describes ceil-sized fixed reduced grids while Bloom's historical plan retains edge rounding. Next compare round vs ceil end-to-end including gather, edge impulses, orientation, guard bands and subviewports; no premature production patch or readiness claim. All publication holds remain.
