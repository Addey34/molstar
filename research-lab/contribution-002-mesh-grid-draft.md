# Draft only — do not submit without owner approval

Target: molstar/molstar master (v6), base edf9a5668bf2d389672c724308119a24373072a6.
Candidate: [8b88ce32](https://github.com/Addey34/molstar/tree/candidate/mesh-grid-refresh-043-r2).
Clean official Build [47982185092](https://github.com/Addey34/molstar/actions/runs/47982185092): 9/9 passed on 2026-12-08. Recheck upstream before submission.

## Suggested issue title

Instance culling grid retains stale bounds after a mesh-only geometry update

## Proposed issue body (English)

Hi,

I found a mesh culling issue while investigating geometry updates on instanced structure representations in v6.

In `updateUnitsValues`, a geometry-only update can change the mesh's invariant bounding sphere without setting `updateMatrix`. The geometry bounds are updated, but the instance grid can retain the previous cell and batch spheres. Those spheres can then incorrectly exclude an instance from the draw list.

I reproduced this using the existing `ElementSphereMeshVisual`, with two atoms and four translated copies. With impostors disabled, changing `sizeFactor` from 1 to 8 and `stride` from 1 to 2 grows the actual mesh bounds without changing the instance transforms.

On current master (`edf9a566`), the regression finds 68 transformed vertex-instance occurrences outside their cell or batch sphere in each of two configurations (base transforms and extra transforms). The proposed correction reduces both to zero. Reverting just the production change reproduces both failures again.

I also checked the actual CPU culling draw list in a separate experiment. In a deliberately chosen orthographic frustum intersecting the grown mesh but not the old cell sphere, seven transformed vertices of instance 0 are inside the view. Current master excludes that instance from the draw list; the candidate retains it. Reverting the change reproduces the same exclusion. A separate native WebGPU framebuffer comparison using the same ElementSphere geometry changes confirms the visible consequence: the original updated scene is blank while the fresh final-size scene contains 120 non-background pixels; the candidate updated scene matches its fresh reference exactly. The comparison used software WebGPU (Mesa llvmpipe), not a physical GPU.

The change rebuilds the instance grid using the new mesh sphere when the existing matrix-update path has not run and the invariant sphere differs. It reuses `updateTransformData` and refreshes the LOD value version. The tests also check that instance identity, picking, markers and transforms are preserved, and that unchanged bounds do not cause repeated grid rebuilds.

- [Small candidate diff](https://github.com/Addey34/molstar/compare/edf9a5668bf2d389672c724308119a24373072a6...8b88ce32c378d08cbd6a37f746066dd78aed59fd)
- [Original / candidate / original regression results](https://github.com/Addey34/molstar/actions/runs/47980089524): two expected failures in each original run, two passing tests with the fix, and 85 related tests passing.
- [Independent culling draw-list experiment](https://github.com/Addey34/molstar/actions/runs/47982274243): original A/B draw no instances, candidate draws instance 0; the seven in-frustum vertices are identical across variants.
- [Native WebGPU framebuffer comparison (software adapter)](https://github.com/Addey34/molstar/actions/runs/47984313813): original 120 pixels differ from fresh reference, candidate zero.
- [v5 targeted differential](https://github.com/Addey34/molstar/actions/runs/47984133069): both original configurations fail, both ported tests pass.
- [Official v5 Build on the clean port](https://github.com/Addey34/molstar/actions/runs/47984535597): lint, Jest and build passed.
- [Official Build on the clean candidate](https://github.com/Addey34/molstar/actions/runs/47982185092): all nine jobs passed.

This is a mesh-specific correction, not a proposed change to all geometry types. I also reproduced the analogous defect on v5 at f4283fea: 6 and 12 transformed vertex occurrences outside their cell or batch bounds in the two configurations, reduced to zero by an experimental port. The targeted v5 tests and the full v5 Build pass (1598 tests, 153 suites; 5 tests skipped). A physical NVIDIA framebuffer run is pending. No physical GPU performance claim.

The implementation and tests were developed with AI assistance under my direction. Would this be a suitable fix for v6, and would you prefer a PR with this regression test?

Thanks!

## Internal review notes — not part of issue body

- Independent ElementSphere framebuffer witness now confirmed on native software WebGPU; do not claim physical GPU verification before local run. Prior combined Blob/grid witness remains separate.
- Current regression exact blobs verified. No relaxed tolerances. 68 is a count of transformed vertex occurrences, not atoms, instances or pixels. The two configurations use four instances each. Geometry bounds shrink may reuse a larger conservative sphere; the test expects exactly one rebuild in this fixture.
- Full clean v6 Build passed 9/9. v5 port full gate passed; physical GPU differential pending; update actual status and recheck upstream and candidate head before submission. No guarantee of acceptance or policy approval inferred from previous contribution.
- Existing issue search is not exhaustive; recheck current upstream and open reports immediately before publication.
- If the owner chooses a direct PR instead, use upstream's template and accurately disclose AI assistance. Never open both issue and PR automatically.
