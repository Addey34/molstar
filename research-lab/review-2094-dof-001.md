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

## 2026-12-08 — live WebGPU review results

Initial run 48028520154 failed before pixel measurements in all variants: harness used whenReadyWithin, absent on the pinned PR revision. Not a PR defect. Corrected harness uses graphics.resources.pending.whenReady() as the existing pinned tests do. New branch lab/review-2094-dof-webgpu-002 HEAD 8ab9393090c804044a3715e2097dc88f2bfa0e3d, direct child of exact PR head; production unchanged. [Run 48029193475](https://github.com/Addey34/molstar/actions/runs/48029193475), job 147349509718, success. Two diagnostic tests passed in each original-A/PR/original-B variant. Five production source files swapped only; PR test declaration and contributor metadata retained throughout. All original A/B result rows exactly identical. Normal and illumination-enabled 64x64 frames: original 480 nonzero RGB pixels at alpha zero, corrected 0; original 0 changed alpha, PR 816 changed alpha, 480 newly covered pixels, 500 -> 980 nonzero-alpha pixels. Original and PR have identical plain and opaque/opaqueBlur SHA-256 per illumination setting; transparency toggle back reproduces each variant's prior blurred digest exactly; no errors reported by graphics.takeErrors. Actual DofPass.render call-through exercised on all on frames, absent on off frames; illumination enabled through real canvas props, no separate illumination-pass call spy, so avoid claiming all illumination paths. Hosted native WebGPU, exact adapter identity not logged, no physical GPU or timing claim. Structured logs extracted, independent checks of original equality, opaque hashes, alpha counts and repeat hashes, archived at [evidence/review-2094-webgpu-002.json](evidence/review-2094-webgpu-002.json) commit 0dfd039323ead8e4061772f4746b1885d399fbca. Diagnostic tests pass for original as well; discriminating evidence comes from metrics rather than red/green assertion. Scoped one-atom synthetic fixture, not general HDR, AA, translucent materials or tiled export proof.

Current-master baseline created with new DOF params blurReach=4/64 and focusRange=1, no production changes; branch lab/review-2094-current-baseline-003 HEAD 61733378c28befec099f19751eff639d36c5768b, run 48029366600 failed before render because checkout shallow parent missing for provenance assertion. Corrected only checkout depth, new lab/review-2094-current-baseline-004 HEAD 0c722d7a14cebb2c65016c1c50c0dec62bd42fd3, same test blob, exact current parent, run observations [{"id":48029567105,"status":"in_progress","head":"0c722d7a14cebb2c65016c1c50c0dec62bd42fd3"}]. No current-master reproduction claim yet. Do not start a competing fix or public review until evidence is evaluated and owner authorizes. Review verdict ORIGINAL_PR_SCOPED_WEBGPU_VALIDATED_CURRENT_BASE_PENDING.
