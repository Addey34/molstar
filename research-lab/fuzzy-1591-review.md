# Independent investigation: fuzzy point postprocessing (#1591 / #1641)

Date: 2026-12-08. Upstream baseline: `edf9a5668bf2d389672c724308119a24373072a6`. Isolated candidate: `21837ede7af033e51df5b63d16e2883fe86bfe13`. No upstream publication or competing PR.

## Findings

The symptom reported in [#1591](https://github.com/molstar/molstar/issues/1591) persists in the v6 baseline. The older [PR #1641](https://github.com/molstar/molstar/pull/1641) attempts to prevent the alpha-one rejection in transparent depth, but its author reports remaining SSAO problems. The current pipeline has two independently testable causes:

1. Fuzzy points are classified as transparent, but the transparent depth path uses global material alpha, not radial per-fragment opacity. At alpha 1 it discards all the tested fragments. At alpha 0.99 or 0.5 the depth alpha is uniform instead of following the radial falloff.
2. The draw table estimates fuzzy points as half transparent. At alpha 1 its minimum transparency is 0.5; default SSAO threshold 0.4 therefore excludes the transparent layer. At alpha 0.99 the estimate is 0.01 and the pass runs. The mean opacity heuristic is not itself the problem.

The candidate passes the existing radial factor through the GLSL material-opacity mechanism and WGSL depth-output helper, and conservatively estimates fuzzy-point minimum transparency from material alpha at alpha 1. The global SSAO threshold and average opacity are unchanged. The clean branch includes a continuity regression test and updates the prior assertion that assumed the old minimum-transparency estimate.

## Experimental evidence

All runs use software rendering. A/B/A compares original, candidate, original in the same workflow with identical test code; it is not a physical GPU benchmark.

| Lot | Run | Executions | Finding |
| --- | --- | ---: | --- |
| 001 | [48065340644](https://github.com/Addey34/molstar/actions/runs/48065340644) | 72 | Reproduced zero transparent depth and absent postprocessing at alpha 1; both browser backends |
| 002 | [48065971834](https://github.com/Addey34/molstar/actions/runs/48065971834) | 72 | Radial depth restored, outline restored; SSAO restored with threshold 1, but not default |
| 003 | [48066784404](https://github.com/Addey34/molstar/actions/runs/48066784404) | 72 | Default SSAO restored; only the two targeted metric rows differ from 002, 34/36 others identical |
| 004 | [48067493381](https://github.com/Addey34/molstar/actions/runs/48067493381) | 432 | 144/144 no-effect image hashes preserved; 108/108 non-fuzzy rows identical; original repeats exact |
| 005 | [48067937850](https://github.com/Addey34/molstar/actions/runs/48067937850) | 54 | All picks correct, reversible marking, exact image hashes without effects and with selection; no depth leak in sampled occluded region |

All 702 rows and recorded SHA-256 image hashes are retained in [fuzzy-1591-001-005.json](evidence/fuzzy-1591-001-005.json). Repetition equality was rechecked after retrieving the stored JSON. Original workflow artifacts: [001](https://github.com/Addey34/molstar/actions/runs/48065340644/artifacts/16170132369), [002](https://github.com/Addey34/molstar/actions/runs/48065971834/artifacts/16170965517), [003](https://github.com/Addey34/molstar/actions/runs/48066784404/artifacts/16170022924), [004](https://github.com/Addey34/molstar/actions/runs/48067493381/artifacts/16170608865), [005](https://github.com/Addey34/molstar/actions/runs/48067937850/artifacts/16170263600).

## Key measurements

Fuzzy points, global alpha 1, 400-point synthetic sphere at 160x160. Effect counts are pixels with a maximum per-channel difference greater than 2/255 relative to that variant's no-effect capture.

| Measure | Baseline GL2 | Candidate GL2 | Baseline GPU | Candidate GPU |
| --- | ---: | ---: | ---: | ---: |
| Nonzero packed transparent depth pixels (outline) | 0 | 5379 | 0 | 5379 |
| Outline changed pixels | 0 | 1470 | 0 | 1473 |
| Default SSAO changed pixels | 0 | 1383 | 0 | 1448 |
| Threshold-1 SSAO changed pixels | 0 | 1383 | 0 | 1448 |

The candidate's default SSAO effect is relatively subtle (maximum 6/255 at alpha 1). The old uniform alpha at 0.99 yielded a stronger effect; this comparison does not establish a visual oracle for the desired SSAO intensity. The 8-bit depth alpha is quantized: nonzero depth with quantized zero alpha and some alpha bytes of 255 can occur. These observations are not evidence of full floating-point opacity at those locations.

Lot 004 tests four styles (square, circle, ring, fuzzy), alpha 1/0.99/0.5, sizes 128/129, blended/WBOIT/DPOIT and both browser backends. Lot 005 tests three modes and three alpha values, both backends, with an opaque sphere occluding one fuzzy point and a visible fuzzy point alongside. Candidate depth samples in the central 5x5 areas were 0/25 behind the occluder and 25/25 at the visible point, in all 18 candidate configurations. The 54 cycles yielded 162 correct pick checks and 54 exact restorations.

## Separate pre-existing center-pixel defect

For a single black fuzzy point centered on a white viewport, at alpha 1, the 129x129 viewport's central pixel is white (255,255,255,255), while the 128x128 viewport's sampled central pixel is (2,2,2,255). Both original and candidate reproduce the odd-size hole in all three transparency modes and both backends. The candidate's depth sample at the missing center remains zero. This is consistent with the exact-alpha-one fragment being excluded from the transparent pass while the object is excluded from the opaque pass. Do not silently include a color-path correction in the present patch: it would change no-effect output and requires its own qualification.

## Official Build gate

[Run 48068386058](https://github.com/Addey34/molstar/actions/runs/48068386058) on the clean candidate. Uses the official nine Build jobs with only branch trigger and read permissions changed. Attempt 1 finished with 8/9 jobs successful. Dawn reported 3044 passed, 13 skipped, one failure in `webgpu-prepare-representation.test.ts:284` (`pending.isReady()` returned true rather than false after adding ball-and-stick). The failure is timing-sensitive in appearance, but attribution is not established. The first targeted attribution run [48070095488](https://github.com/Addey34/molstar/actions/runs/48070095488) stopped before testing because the experimental workflow used a shallow checkout. After fixing the checkout, [48070564109](https://github.com/Addey34/molstar/actions/runs/48070564109) executed the unchanged six-test file three times per revision in order A1/B1/B2/A2/A3/B3: every run passed all six tests (36/36), including the initially failing assertion. This does not reproduce the original failure or demonstrate that it predates the candidate. A failed-job-only retry of the full official run was requested on the identical candidate; attempt 2 is pending. No change to production code or test assertions was made in the attribution workflow.

## Limits and disposition

The candidate is intentionally small (19 changed lines across three engine files plus 19 lines in the unit test, excluding CI). Browser tests use synthetic scenes and software adapters. No physical GPU, original issue's exact molecular scene, all AA combinations, per-group transparency, or full performance benchmark has been independently qualified. The missing center pixel is pre-existing and explicitly outside this candidate's scope. A visual reference for physically appropriate SSAO intensity remains unavailable. This work supports the existing PR author's investigation; it is not a request to merge or close either upstream item yet.

## Suggested comment (not posted)

I reproduced #1591 on the current v6 master (edf9a5668) on Chromium WebGL2 and WebGPU software backends. There appear to be two independent causes: the transparent depth path does not use fuzzy point radial opacity, and the draw table's minimum-transparency estimate excludes alpha-1 fuzzy points from the default transparent SSAO pass.

An isolated three-file experiment passes the radial opacity through the existing depth helpers and uses a conservative minimum-transparency estimate without changing the global threshold. It restores outlines and default SSAO in the synthetic fixture. A/B/A checks across four point styles, three transparency modes and two viewport sizes preserve all 144 no-effect image hashes. A separate mixed scene preserves picking, marking and sampled opaque occlusion. There is also a pre-existing exact-center pixel hole at alpha 1, which I have kept outside this patch.

I have kept the investigation in my fork, with no competing upstream PR. The experimental evidence is available if useful. The full official Build result and the limits of the synthetic fixture should be taken into account before deciding whether to adopt the approach.
