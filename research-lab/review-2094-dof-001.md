# Independent assistance — upstream PR #2094

Status: REVIEW_STARTED, experimental results pending. No upstream review, comment or PR submitted.

## Provenance
- Author PR: https://github.com/molstar/molstar/pull/2094 (ZuolinCheng).
- Exact PR head: b8a16b58c6152291ce5924649591f86fc001b6be.
- Actual common ancestor with current upstream: 5ecef87055d2248b52ec850dfed248d492afef44; current upstream edf9a5668bf2d389672c724308119a24373072a6, comparison diverged 3 ahead/10 behind. PR API mergeable=false.
- Author reports WebGL2 pixel regression and 147 related tests; explicitly no live WebGPU or full illumination coverage.
- Review branch lab/review-2094-dof-webgpu-001 HEAD b5ec0f80654e01b688e548c9e11015dbd7cf3167, direct child of exact PR head. Adds only focused test and workflow. No author's production file modified in the committed branch. Workflow temporarily restores five production files from common ancestor for A/B/A, same harness and dependencies.
- Run https://github.com/Addey34/molstar/actions/runs/48028520154 job 147347218546. At initial check install/native setup succeeded, replay active. No pass/fail claim yet.

## Independent live-render diagnostics
Single red atom, 64x64, fixed focus offset, nine samples a side, no AA/marking, transparent/opaque and normal/illumination rendering, toggling transparency back on. Raw drawing-buffer bytes, call-through DofPass.render spy to check effect invocation, GPU errors checked, alpha coverage, RGB changes, zero-alpha RGB, RGB above alpha, SHA-256. Diagnostic rather than presupposed success: inspect actual results, check alpha/color interpretation and reproducibility before making claims. Hosted adapter not qualified as physical hardware.

## Current-master integration notes
- DofEffect is now registered in canvas3d/effects/dof.ts; it plans the pass through EffectIO with depth products. DofPass.render uses EffectBuilder.fullscreen and owns explicit dispose. Old draw.ts/illumination.ts direct call-site changes cannot be copied verbatim.
- Current sampling uses blurReach relative to full frame height, focusRange, bounded texture reads and runtime uBlurSamples/uBlurSpread; do not restore obsolete blurSize/PPM, unbounded reads or old override loops.
- EffectIO currently has no transparentBackground field, and underlays can affect actual coverage. A direct copy of the old transparent-background branch requires a design decision. Investigate existing coverage semantics before choosing routing; do not introduce a public API change speculatively.
- Alpha variant in PR uses quadratic taps versus existing separable RGB+weight pass when half-float targets supported. Cost is a theoretical sample-count consideration, not a measured performance regression. Preserve opaque path and evaluate resource lifetime if porting.
- Keep author credit; any eventual adaptation is assistance, not an independent competing fix. No publication without owner approval.

## Next
Read differential logs, fix harness only if invalid, compare opaque outputs and transparent coverage, distinguish real defects from test limitations. Only then assess current-master compatibility or a small suggested change. Stop if no useful independent evidence.
