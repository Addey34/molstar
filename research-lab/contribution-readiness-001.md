# Mol* contribution readiness — 2026-12-07

Reference upstream commit: `a1748dced5c8643b5d4f22285d1543de0ba35408`. All candidates are independent of one another. Research branches and workflows are retained on the fork only; no new upstream issue, comment or PR is authorized. Await the response on molstar/molstar#2090 and establish the preferred contribution process before submitting.

## Candidate 1: CPU blob surface bounds

- Branch: `candidate/blob-cpu-bounds-043`, head `07a156d9e6388197663f7e662cd1cf310120ac9b`.
- Suggested title: Ensure CPU blob surface bounds enclose extracted mesh vertices.
- Problem: an atom-derived heuristic can underestimate a blob's generated surface; atom extrema are also unsafe for bounds transformed across instances.
- Change: preserve heuristic center and radius floor, expand radius to include actual vertices, discard invalid extrema metadata. Both CPU visual paths. No private constructor exports.
- Evidence: [043-F](https://github.com/Addey34/molstar/actions/runs/47753284405), 18 exact geometry digests and 6 original transformed violation rows reduced to zero; [043-G](https://github.com/Addey34/molstar/actions/runs/47754653780), 162 comparisons of bounds strategies. Original radius floor deliberately retained; culling tightness not claimed optimal.
- New standalone visual regression tests: [043-P](https://github.com/Addey34/molstar/actions/runs/47762299227), green: both unit and structure tests failed specifically on geometric confinement with original code and passed with candidate. Run typecheck, formatting and project-required tests before readiness.
- Draft PR description: The initial sphere is based on atomic bounds, but blob extraction can generate vertices beyond it. Use the actual CPU mesh vertices to expand the sphere and avoid carrying atom extrema into instance-bound calculations. The regression exercises both visual paths and repeated radius-offset changes.

## Candidate 2: temporal marking depth

- Branch: `candidate/marking-temporal-037-r5`, head `38d6110d9e33b0d91f76b0b613fc6f47bf2b5e16`.
- Suggested title: Avoid reusing shifted scene depth when all objects are marked.
- Change: one condition in getSceneDepth, so all-marked shifted samples do not reuse an opaque depth image where there is nothing unmarked to occlude marking.
- Evidence: [037-R4](https://github.com/Addey34/molstar/actions/runs/47752092015); 12/12 interactive and full comparisons agree with an independent public-props control, vs original 4/12 interactive and 8/12 full.
- Remaining: integrate a minimal visual regression without lab-wide trace hooks; validate partially marked, transparent/volume, pipeline prewarm/asIfMarked cases and comments. The clean candidate has not itself run CI.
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
