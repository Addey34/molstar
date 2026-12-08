# Final draft — awaiting explicit upstream publication approval

Target: molstar/molstar v6 master edf9a5668bf2d389672c724308119a24373072a6 and v5 f4283feaefcb702d1447c6d73039a4d9f290fee0.
Exact candidates: v6 8b88ce32, v5 5129824e. Both official Builds passed.

## Suggested issue title

Instance culling grid retains stale bounds after a mesh-only geometry update

## Proposed issue body (English)

Hi,

I found an instance culling issue affecting v5 and v6: when a mesh geometry update changes its invariant bounding sphere without setting `updateMatrix`, the geometry bounds are updated but the instance grid can retain its previous cell and batch spheres. This can incorrectly exclude an instance from rendering.

**Reproduction:** use `ElementSphereMeshVisual` with two atoms and four translated copies, impostors disabled, and change `sizeFactor` from 1 to 8 and `stride` from 1 to 2. In a deliberately chosen orthographic frustum, the original v6 draw list excludes an instance with seven vertices inside the view.

The proposed correction reuses `updateTransformData` when the mesh sphere changes and the matrix-update path has not run, and refreshes the LOD value version. The regression tests check instance identity, picking, markers, extra transforms and that unchanged bounds do not trigger repeated grid rebuilds.

| Check | Original | Corrected |
| --- | ---: | ---: |
| v6: vertex-instance occurrences outside cell/batch spheres (each of two configurations) | 68 | 0 |
| v5: base / extra transforms | 6 / 12 | 0 / 0 |
| v6: pixels differing from a freshly created final-size mesh | 120 | 0 |

The framebuffer result was reproduced on both Mesa llvmpipe and my physical NVIDIA RTX 5070 Ti (Windows, D3D12, driver 621.47). On the latter, an original/candidate/candidate/original sequence produced identical results within each variant, with the original updated scene blank and the corrected scene matching the fresh reference exactly. This is a targeted rendering correctness test, not a GPU performance benchmark.

- [v6 candidate diff](https://github.com/Addey34/molstar/compare/edf9a5668bf2d389672c724308119a24373072a6...8b88ce32c378d08cbd6a37f746066dd78aed59fd) · [regression](https://github.com/Addey34/molstar/actions/runs/47980089524) · [Build (9/9)](https://github.com/Addey34/molstar/actions/runs/47982185092)
- [v5 candidate diff](https://github.com/Addey34/molstar/compare/f4283feaefcb702d1447c6d73039a4d9f290fee0...5129824ede9a79117c7a84ad8a52fab9cfbd33ff) · [regression](https://github.com/Addey34/molstar/actions/runs/47984133069) · [Build (1598 tests passed, 5 skipped)](https://github.com/Addey34/molstar/actions/runs/47984535597)
- [Draw-list experiment](https://github.com/Addey34/molstar/actions/runs/47982274243) · [software framebuffer experiment](https://github.com/Addey34/molstar/actions/runs/47984313813) · [local NVIDIA report](https://github.com/Addey34/molstar/blob/6f2b18870ca62f6d618eaf88b5fb46c6e27c595e/research-lab/evidence/mesh-grid-043-r2-physical-gpu-report.json) · [local test runner](https://github.com/Addey34/molstar/tree/2b908a825a0cfd54b018e51d9a5085c700af28f3)

The implementation and tests were developed with AI assistance under my direction. Would this be a suitable fix, and would you prefer a PR targeting v5, v6, or both?

Thanks!

## Internal review notes — not part of issue body

- The local report is transcribed from the owner's terminal REPORT JSON, not independently retrieved from their computer. Raw logs remain locally under .cache/grid-gpu-qunOL6. Exact expected source hashes, commit, adapter identity and ABBA outcomes agree.
- Framebuffer verification is v6 only, software WebGPU and one NVIDIA physical adapter. v5 verified by geometry regression and full Build. No claim of physical v5 rendering, every GPU/backend, common camera incidence, GPU performance gains or general bounds correctness. Counts are transformed vertex occurrences, not atoms or instances. No images captured as artifacts in this experiment.
- Clean v6 Build 9/9 and v5 Build successful. Upstream heads and both exact candidates rechecked unchanged, no direct duplicate identified in targeted search, not exhaustive.
- First contribution recognition does not establish blanket AI policy or acceptance of this issue. One issue only, no simultaneous PRs. Publication remains subject to explicit owner authorization.
