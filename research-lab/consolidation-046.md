# Consolidation 046 — 2026-12-07

Reference upstream a1748dced5c8643b5d4f22285d1543de0ba35408 (verified in preceding cycle). This is a research register descended from 041, not a merge of experiments or a proposed upstream patch.

| Work | Evidence | Decision |
|---|---|---|
| CIF #2090 | fork draft #1, 9124fc0bc241bcc76dfb6071b18362e3e0bdcf38; upstream comment #7454434233 | Separate, await maintainer. Response not rechecked in this cycle. |
| Gaussian 042-A R2 | run 47746566197, 64 timed computations, 4 real structure/resolution cases, exact field, IDs, mesh attributes and metadata; median density reduction 10.6–20.3%, combined density/extraction 7.0–10.8% | Prefer minimal row cutoff, not separable approximation; credit earlier P8 audit. |
| Gaussian 042-C | clean 8f486651f55bff033348a3e9447e433f16f1b43a, run 47747374244, 1504 Core tests passed, 44 skipped, targeted regression, formatting, lint and Core typecheck passed | Preserve candidate; cancellation/full workspace and Windows checks remain. No upstream submission. |
| Memory 042-B / D R2 | run 47746769804: 72 pairs, 27 corrected undercounts; clean 02ac48f891c936d667f9e499ed0aca6f09f69c76, run 47748540834: 10 native tests, Graphics/Headless typecheck, formatting/lint pass | Preserve clean patch. Ordinary WebGPU nominal texture bytes only; not physical VRAM, not allocation reduction. Cube/WebGL conventions separate. |
| Temporal 037-R2/R3 | runs 47747222163 and 47748443064: 96+144 action pairs, 16+16 original divergences, zero candidate divergence, unchanged event-kind sequences, 16+16 changed full references; software profiles | Retain intervention, independent material/visual oracle before clean patch. Full-vs-natural agreement alone is insufficient. |
| Blob 043-A | 47747817399: 18 synthetic CPU cases, 8 outside (4 distinct geometries), max excess 6.7672468795 Å | Defect confirmed, not claim visible disappearance. |
| Blob 043-B R1/R2 | 47748978009: 6 legitimate GPU capacity refusals at 0.5 Å, 22 pass; 47749625173: all 10 diagnostics, 4 outside each CPU/GPU, 1CBS four controls inside; pair-60 GPU required 52.8964 Å vs heuristic 47.7343 Å; full grid 361.9891 Å | Respect capacity. Reject full grid as default. |
| Blob 043-C | 47750339042: 28 tests, all 10 range diagnostics complete, no GPU vertex outside recorded support range; pair-60 support radius 114.3923 Å, asynchronous | Retain evidence; reject unconditional replacement, no first-frame guarantee. |
| Blob 043-D | 32d27e7b7fa2bdf6e1d640ce1ada84230b539edb, run 47751299883 launched | CPU-only fixed-center expansion vs native bounds and old extrema; 40 transformed cases, 80 measured pairs planned. No results yet. |
| Tiled effects 044-A | 47749766725: 6 pass, 6 measured image equivalence failures, 4 GPU stalls; GL context 4460–6141 pixels >1; GPU local 298/315 | Isolate effects, not attribute to any specific pass yet. Cross-backend image metrics differ from whole/tiled metric. |
| Tiled effects 044-B | 4d28ba08f9bdbb48a5c32394af136bbb4e61f87f, run 47751110990 launched | WebGL2 8 factorial context combinations; WebGPU 6 local cases; fixed landscape dimensions and tile limit. Native tolerances unchanged. No results yet. |
| Tensor #1736 / composition #1952 | 041 evidence | Preserve, no upstream post; no new API; rejected unconditional composition. |
| Repeated mip generation 039-B | 041 evidence | Hold pending actual workload benefit; no timing claim. |

## Next gates

1. Read 044-B and 043-D after completion; address infrastructure failures distinctly from algorithmic failures.
2. Isolate responsible tiled effect and save actual whole/tiled pixels (runner's regular PNGs are whole images). Separate GPU context stalls from image errors.
3. CPU blob patch only after transformed instances, actual CPU unit/structure visual and reused mesh qualification; retaining atom extrema may invalidate expanded radius for 2–14 instances. GPU solution separately; no extra synchronization without evidence.
4. Temporal independent oracle, then clean candidate if successful.
5. Freeze two qualified clean patches on their exact refs. Do not mix lab workflows into candidate commits.
6. No upstream comments or PRs until user authorization and maintainer preference gate. No main modifications. No broad new project audit before these gates.

All evidence from prior verified structured CI logs. This register does not re-download artifacts, validate current CI billing, run tests, or independently check #2090. New workflows are in progress at writing. Previous lab 041 and its conclusions remain historical.
