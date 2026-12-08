# Independent qualification: molstar/molstar#1954

Date: 2026-12-08. Baseline: `edf9a5668bf2d389672c724308119a24373072a6` (upstream master verified unchanged at closure). Issue open with no additional comments. No engine modification proposed.

## Finding

The original request for marking direct-volume geometry appears implemented by step 11 of the [direct-volume performance plan](https://github.com/molstar/molstar/blob/edf9a5668bf2d389672c724308119a24373072a6/.v6/plans/gl/direct-volume-performance.md#L279-L313). Both marking depth and mask passes include scene volumes when fragment-depth support is available. The ray marcher uses the accumulated opacity threshold (surfaceOpacity), not the bounding box as the marking surface. Picking is also implemented. The documented WebGL1 limitation without fragment depth remains.

## Independent verification

[Lot 001](https://github.com/Addey34/molstar/actions/runs/48062556340): unchanged upstream visual cases renderer/marking/direct-volume, renderer/marking/direct-volume-surface-opacity and renderer/pick/direct-volume ran on Chromium WebGL2 and WebGPU (6/6 passes). The independent lifecycle exercised a synthetic 32^3 blob volume, surfaceOpacity 0.1/0.3, volumeResolutionScale 0.5/1, two separate runs per configuration. Six transitions per cycle: partial select, deselect, whole highlight, remove highlight, reselect, clear. 16 cycles, 96 transitions; all three clearing transitions per cycle restored the original RGBA8 bytes exactly, repeated selection matched the first selection exactly. Metrics reproduced across runs. 88 transitions were marking-only; the 8 first selections on WebGPU also caused a scene frame.

[Lot 002](https://github.com/Addey34/molstar/actions/runs/48064106122): identical fixture, fresh context for each configuration, explicit interaction preparation versus cold, two separate runs. 32 cycles, 192 transitions. All image comparison metrics match across preparation modes and repetitions. All 96 prepared transitions were marking-only. All 8 cold WebGPU first selections tracked 3 new asynchronous resource tasks and 3 settled notifications, with a marking frame followed by a scene frame. Explicit `await canvas.prepare({ interaction: true })` tracked 4 tasks per WebGPU context before interactions; all prepared first selections tracked 0 new tasks and drew marking only. WebGL2 tracked no new work on the first selection in either mode. This controlled intervention supports the initialization explanation rather than a persistent redraw regression. It does not identify individual task types or measure their duration.

The upstream visual harness deliberately disables automatic idle warm-up; upstream [canvas-sync.test.ts](https://github.com/molstar/molstar/blob/edf9a5668bf2d389672c724308119a24373072a6/packages/plugin/headless/src/_test/canvas-sync.test.ts#L406-L431) already describes the first-mark preparation behavior. [prepare.ts](https://github.com/molstar/molstar/blob/edf9a5668bf2d389672c724308119a24373072a6/packages/graphics/src/canvas3d/prepare.ts#L115-L140) exposes explicit interaction preparation. The resource-settled subscription in canvas3d.ts requests a draw.

## Cumulative results

- 6 official visual case/backend executions passed.
- 48 independent cycles, 288 transitions; 272 marking-only transitions, 16 with an extra scene frame (all cold first WebGPU selections).
- 144 clear/deselect/remove-highlight transitions restored the base image byte-for-byte; 48 reselect comparisons were exact. Repeated base captures were exact.
- 96/96 prepared transitions were marking-only.
- Whole highlight at surfaceOpacity 0.3 changed 1501–1506 pixels by >2 levels; at 0.1, 2316–2321. Partial selection changed 409–432 pixels. These counts are descriptive, not cross-backend pixel equivalence criteria.
- Full metrics and frame events from both campaigns are preserved in [volume-1954-lifecycle.json](evidence/volume-1954-lifecycle.json). Original artifacts: [001](https://github.com/Addey34/molstar/actions/runs/48062556340/artifacts/16168682443), [002](https://github.com/Addey34/molstar/actions/runs/48064106122/artifacts/16170300312). Artifacts expire; the JSON is retained in the fork.

## Limits and disposition

Software adapters only (Chromium WebGL2 ANGLE/Mesa llvmpipe and WebGPU SwiftShader), synthetic volume, selected opacity thresholds and resolutions. The official cases exercise occlusion and picking; the independent lifecycle uses a lone volume without occluders. No physical GPU, WebGL1, Gaussian density representation, all transparency modes, or large real maps independently qualified. No new performance timing claims. The issue's terse original scope does not specify those additional cases. The results support maintainer review for closure as already implemented, not an assertion that all possible volume marking cases are flawless. No need for a competing patch.

## Suggested upstream comment (not posted)

I checked the current v6 master (edf9a5668) against this request. Step 11 of the direct-volume performance plan appears to implement the marking support. The three existing marking/picking visual cases passed on both Chromium WebGL2 and WebGPU software backends.

I also ran 48 independent lifecycle cycles (288 marking transitions) on a synthetic 32^3 volume at two surfaceOpacity thresholds and two resolution scales. Selection, highlight and clearing worked, with all clearing operations restoring the original image exactly. The first cold WebGPU selection also requested a scene frame; explicitly preparing interactions eliminated this in all 8 prepared WebGPU cycles, with identical image metrics.

Evidence: https://github.com/Addey34/molstar/actions/runs/48064106122 and https://github.com/Addey34/molstar/actions/runs/48062556340 . This looks like a candidate for closure as already implemented, subject to your intended scope. No engine changes proposed.
