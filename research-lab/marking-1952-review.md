# Independent investigation: molstar/molstar#1952

Status: diagnostic complete on software renderers; no engine patch proposed. Prepared 2026-12-08. Upstream issue open with no additional comments at the time checked. Upstream baseline `edf9a5668bf2d389672c724308119a24373072a6` (unchanged at closure).

## Summary for maintainers

The reported silhouette tint survives the v6 marking architecture. A deterministic two-object opaque, unlit scene on the unmodified baseline reproduces it with FXAA, SMAA, immediate and temporal multisampling (including multisampling alone). An unfiltered control is exact. The result is independently reproduced on native Dawn, Chromium WebGL2 (ANGLE/Mesa llvmpipe), and Chromium WebGPU (SwiftShader). Software paths only; no physical GPU was tested for this issue.

The existing material-colour path (`marking.enabled=false`, `renderer.colorMarker=true`) is an available workaround if marking outlines and the optimized overlay redraw are not needed. In the full-strength white dimming scene on white and grey opaque backgrounds, all 36 unique configurations matched a separately recoloured geometry reference exactly; both independent runs and repeated captures agree. This is not a recommendation to change defaults or to disable marking generally.

## Evidence

| Lot | Scope | Run | Result |
| --- | --- | --- | --- |
| 001 | Native Dawn: 9 settings twice | [48051269108](https://github.com/Addey34/molstar/actions/runs/48051269108) | 8/9 settings show edge residual >2; repeat metrics exact |
| 002 | Read actual base and overlay GPU textures; reconstruct source-over on right half | [48051933321](https://github.com/Addey34/molstar/actions/runs/48051933321) | 18 executions; maximum reconstruction error 1/255; no pixel >2; exact repeat metrics |
| 003 | Browser WebGL2 and WebGPU, 9 settings each twice | [48054652972](https://github.com/Addey34/molstar/actions/runs/48054652972) | 16/18 settings affected; repeat metrics exact |
| 004 | Independent recolour oracle, two opaque backgrounds | [48055355183](https://github.com/Addey34/molstar/actions/runs/48055355183) | 32/36 settings differ at edges; 4 unfiltered controls exact |
| 005 | Material route vs its own recolour oracle | [48059926800](https://github.com/Addey34/molstar/actions/runs/48059926800) | 72/72 executions, 36/36 unique settings byte-exact to matched oracle |

[PNG and raw captures from lot 002](https://github.com/Addey34/molstar/actions/runs/48051933321/artifacts/16163331852), [lot 003 metrics](https://github.com/Addey34/molstar/actions/runs/48054652972/artifacts/16164529654), [lot 004 metrics](https://github.com/Addey34/molstar/actions/runs/48055355183/artifacts/16164997838), [lot 005 metrics](https://github.com/Addey34/molstar/actions/runs/48059926800/artifacts/16167228649). Actions artifacts have 14-day retention. The complete lot 005 metric rows are preserved below and in the accompanying JSON.

## Composition mechanism

The current marking overlay is antialiased independently and accumulated separately from the scene. The final premultiplied source-over blend is itself correct. In lot 002 the CPU reconstruction from actual GPU textures matched all inspected right-half pixels within one 8-bit level.

For temporal MS without spatial AA at pixel (77,58), source chroma/255 = 0.500244140625 and overlay alpha = 0.499755859375. The predicted red chroma after blending is 64 (rounded), exactly as measured. For simple white dim over white background this reduces to the coverage product c(1-c). SMAA has additional differences between filtered colour and mask coverage, so this simple model is not a general correction.

For per-sample source colour C, premultiplied overlay O, alpha a, the desired mean of O+C(1-a) differs from mean(O)+mean(C)(1-mean(a)) by the colour-alpha covariance term (the latter minus the former is Cov(C,a), channelwise). The two means do not in general contain sufficient information to recover that term. A shader-only heuristic is therefore not a general exact repair.

Relevant upstream code: [marking.ts](https://github.com/molstar/molstar/blob/edf9a5668bf2d389672c724308119a24373072a6/packages/graphics/src/canvas3d/passes/marking.ts#L478-L492) (present), [overlay accumulation and composition](https://github.com/molstar/molstar/blob/edf9a5668bf2d389672c724308119a24373072a6/packages/graphics/src/canvas3d/passes/marking.ts#L844-L860), [material route](https://github.com/molstar/molstar/blob/edf9a5668bf2d389672c724308119a24373072a6/packages/graphics/src/canvas3d/passes/marking.ts#L105-L108), [GLSL marker colour](https://github.com/molstar/molstar/blob/edf9a5668bf2d389672c724308119a24373072a6/packages/graphics/src/gl/webgl/shader/chunks/apply-marker-color.glsl.ts), [WGSL material](https://github.com/molstar/molstar/blob/edf9a5668bf2d389672c724308119a24373072a6/packages/graphics/src/gl/webgpu/shader/chunks/material.wgsl.ts).

## Lot 005 measured results

All values in 8-bit levels. Edge pixels classified using the undimmed image; the full material comparison covers all four channels and all pixels against its own recolour oracle. AA modes off/FXAA/SMAA; multisampling off/on/temporal with sample level 2 (four samples for on/temporal).

| Backend | Background | AA | MS | Overlay edge pixels >2 | Overlay edge max | Material max (all pixels/channels) |
| --- | --- | --- | --- | ---: | ---: | ---: |
| webgl2 | #ffffff | off | off | 0 | 0 | 0 |
| webgl2 | #ffffff | fxaa | off | 64 | 59 | 0 |
| webgl2 | #ffffff | smaa | off | 58 | 18 | 0 |
| webgl2 | #ffffff | off | on | 37 | 66 | 0 |
| webgl2 | #ffffff | fxaa | on | 96 | 65 | 0 |
| webgl2 | #ffffff | smaa | on | 91 | 36 | 0 |
| webgl2 | #ffffff | off | temporal | 37 | 64 | 0 |
| webgl2 | #ffffff | fxaa | temporal | 95 | 64 | 0 |
| webgl2 | #ffffff | smaa | temporal | 91 | 37 | 0 |
| webgl2 | #606060 | off | off | 0 | 0 | 0 |
| webgl2 | #606060 | fxaa | off | 64 | 37 | 0 |
| webgl2 | #606060 | smaa | off | 58 | 53 | 0 |
| webgl2 | #606060 | off | on | 37 | 41 | 0 |
| webgl2 | #606060 | fxaa | on | 84 | 41 | 0 |
| webgl2 | #606060 | smaa | on | 94 | 52 | 0 |
| webgl2 | #606060 | off | temporal | 37 | 40 | 0 |
| webgl2 | #606060 | fxaa | temporal | 84 | 40 | 0 |
| webgl2 | #606060 | smaa | temporal | 94 | 52 | 0 |
| webgpu | #ffffff | off | off | 0 | 0 | 0 |
| webgpu | #ffffff | fxaa | off | 70 | 61 | 0 |
| webgpu | #ffffff | smaa | off | 58 | 18 | 0 |
| webgpu | #ffffff | off | on | 37 | 65 | 0 |
| webgpu | #ffffff | fxaa | on | 95 | 65 | 0 |
| webgpu | #ffffff | smaa | on | 91 | 33 | 0 |
| webgpu | #ffffff | off | temporal | 37 | 63 | 0 |
| webgpu | #ffffff | fxaa | temporal | 95 | 64 | 0 |
| webgpu | #ffffff | smaa | temporal | 91 | 34 | 0 |
| webgpu | #606060 | off | off | 0 | 0 | 0 |
| webgpu | #606060 | fxaa | off | 70 | 38 | 0 |
| webgpu | #606060 | smaa | off | 58 | 53 | 0 |
| webgpu | #606060 | off | on | 37 | 41 | 0 |
| webgpu | #606060 | fxaa | on | 85 | 41 | 0 |
| webgpu | #606060 | smaa | on | 94 | 52 | 0 |
| webgpu | #606060 | off | temporal | 37 | 40 | 0 |
| webgpu | #606060 | fxaa | temporal | 84 | 40 | 0 |
| webgpu | #606060 | smaa | temporal | 94 | 51 | 0 |

## Architectural recommendation

Keep the existing optimized marking path and current defaults. The material-colour path is a conditional workaround, not a feature-equivalent replacement: it disables marking outlines and removes the inexpensive marking-only redraw. The project's own [modular-passes plan](https://github.com/molstar/molstar/blob/edf9a5668bf2d389672c724308119a24373072a6/.v6/plans/gl/modular-passes.md#L500-L505) records significant performance reasons for retaining that pass (RTX 4070 Ti, PetWorld hover: WebGL2 0.50 vs 10.70 ms; WebGPU 0.88 vs 1.36 ms; multi-sampled 0.81 vs 26.20 ms and 1.19 vs 4.16 ms, respectively). These are upstream measurements, not new benchmarks.

A future exact correction would need to retain colour/coverage correlation or perform appropriate compositing before filtering/accumulation. Either direction must be reviewed against the cached-base redraw design. Do not introduce a blanket material fallback or a per-pixel coverage heuristic without testing visual semantics, depth/transparent layers, SSAO/fog, HDR, marking interactions, shared views and redraw cost. No new implementation is proposed here.

## Limits

Only synthetic, separated opaque objects, full-strength white dimming, two opaque backgrounds, software adapters, with fog/SSAO and other effects disabled in the browser fixture. This investigation does not claim correctness with partial dim strength, transparency, overlapping objects, arbitrary colours, illumination, physical GPUs or real large molecular scenes. Native Dawn and browser fixtures are not identical, so cross-campaign pixel counts should not be equated. Software backends give independent implementations, not physical hardware evidence. The reported reproduction is of the described symptom; the exact original scene was not supplied in the issue. Diagnostic CI success means the fixture ran successfully, not that the upstream defect is fixed.

## Reproduction

Read-only production baseline. Lab branch `lab/assist-marking-1952-005`, pinned commit `11025f948def43ae29d0af867a7358d7244e0043`. Install workspace dependencies with the lockfile and Playwright Chromium, then use the exact commands in [the workflow](https://github.com/Addey34/molstar/blob/11025f948def43ae29d0af867a7358d7244e0043/.github/workflows/lab-assist-marking-1952-005.yml). Browser diagnostic is on-demand only. No comparison thresholds changed and no production graphics source modified.

## Suggested short issue comment (not posted)

I independently reproduced this on the current v6 master (edf9a5668) with native Dawn and Chromium WebGL2/WebGPU software backends. It also occurs with FXAA and multisampling alone. Reading the actual base and marking layer textures and reconstructing the final blend on CPU gives a match within 1/255, consistent with the coverage being applied to an already filtered/accumulated image.

For a simple opaque two-object fixture, the existing material-colour route (marking.enabled=false, renderer.colorMarker=true) matched an independently recoloured reference byte-for-byte in all 36 combinations (two backgrounds, three AA settings, three MS settings, two browser backends). This is only a workaround when marking outlines and fast marking redraw are not required. I have not changed the engine, and would avoid replacing the optimized overlay by default given the documented hover performance trade-off.

Reproduction and numerical evidence: https://github.com/Addey34/molstar/actions/runs/48059926800 . Happy to share more details if useful.
