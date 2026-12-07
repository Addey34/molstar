# Mol* — independent contribution reserve

Snapshot: 2026-12-07. Pinned upstream master: `a1748dced5c8643b5d4f22285d1543de0ba35408`.
Publication policy: HOLD. No upstream issue, comment, PR, or default-branch change authorized.
This is the current compact index; the chronological evidence and unsuccessful runs remain in [contribution-readiness-001.md](contribution-readiness-001.md).

## Exact candidates and evidence

| Candidate | Exact head | Official Build | Primary discriminating evidence |
| --- | --- | --- | --- |
| Mesh grid refresh | `896f2018419f293949b9d47b45788600245849e9` | [9/9](https://github.com/Addey34/molstar/actions/runs/47798843874) | [043-AB](https://github.com/Addey34/molstar/actions/runs/47796296045): natural non-Blob growth, original 68 transformed vertices outside cell/batch per mode, candidate zero, state preserved |
| CPU Blob bounds | `36fd6caaaca5012f6a99d7d0ed41a419b2b65a49` | [9/9 after documented retry](https://github.com/Addey34/molstar/actions/runs/47764083575) | [043-P](https://github.com/Addey34/molstar/actions/runs/47762299227): two CPU visual paths fail original enclosure assertion and pass candidate |
| Temporal marking | `6cbf0cfb6944819108aa29a2fe814e743738e369` | [9/9 after documented retries](https://github.com/Addey34/molstar/actions/runs/47764099289) | [037-R4](https://github.com/Addey34/molstar/actions/runs/47752092015): interactive 4/12 to 12/12, full 8/12 to 12/12; [037-R6](https://github.com/Addey34/molstar/actions/runs/47763290839): focused 5/6 to 6/6 |
| Bloom R2 | `64a0d54d3bd35d8c0d868b9407373b04db955b19` | [9/9 after documented retry](https://github.com/Addey34/molstar/actions/runs/47774258328) | [044-K](https://github.com/Addey34/molstar/actions/runs/47773543140): three native tests fail original (5667/11217/13701 pixels beyond one level), pass candidate (0/0/0) |
| FXAA | `63832766a87a96a663d75f16bc01140ac25e7683` | [9/9 after documented GL retry](https://github.com/Addey34/molstar/actions/runs/47805478750) | [045-Y R3](https://github.com/Addey34/molstar/actions/runs/47805523293): original 240 pixels and 9 on one line; candidate 1 and 1, overall exit0 |

All five independent candidates are Build-qualified (45/45 official jobs in their final runs). FXAA exact visual and Dawn gates are green. Its final GL retry, job 146594798593, passed 1139 tests with 1209 skipped, including the radial-gradient case. The first R3 GL failure and the successful four-way differential remain documented. All five candidates are frozen for this phase, not authorized for upstream submission. Every candidate has its own changelog and tests; no lab workflows inside candidate diffs. The five independent diffs total 19 files, +582/-13 lines; production changes +126/-9. This is not a qualified combined branch.

## Dependency and sequencing

- Mesh grid refresh fixes a shared mesh update path independently of Blob. Prefer it before CPU Blob if presenting the complete dynamic rendering defect. Blob is a separate enclosure invariant and can be evaluated independently; do not imply it alone fixes dynamic instance culling.
- [043-AD](https://github.com/Addey34/molstar/actions/runs/47797565253) tested exact combined production blobs: 9 CPU regression tests and one native framebuffer test, combined equals fresh reference byte-for-byte, Blob-only misses 24 pixels in deliberately adversarial view. Duplicate run not independent evidence.
- Marking is the smallest independent production patch (4 added lines including author/comment, 1 removed). If maintainers prefer a very small review, it is a plausible alternative first topic.
- Bloom and FXAA alter sampling behavior and need more detailed reviewer explanation, especially full-frame differences and hardware cost. Do not send all five together. No ranking is a maintainer commitment.

## Remaining limits, not hidden by CI

- Hosted native/browser results use software rendering. No measured physical GPU performance for the final Bloom or FXAA patches; no acceleration or zero-cost claim.
- Bloom odd-size whole images can change; scalar lattice oracle and native regressions support scoped tiling correction, not universal pixel equivalence. Retained existing round allocation deliberately.
- FXAA full-frame outputs can change and seven broader cross-backend visual cases remain failing in the 12-case diagnostic; the selected six-iteration CAS regression passes the complete standard visual comparison. Nearest path parity tested on finite rgba8 fixtures; no universal guarantee for all formats/GPUs.
- CPU Blob/Grid geometry and instance state tested on finite fixtures. Mesh-only refresh, not other geometry kinds. No blanket correctness claim for all culling. GPU Blob is research only, not a candidate.
- Marking focused policy tests exercise existing private method; visual public-props oracle provides separate behavioral evidence. No universal rendering-mode coverage.
- Previous CI failures and retries remain recorded. Non-reproduction is not root-cause attribution. Official Build is not all nightly heavy or visual suites.
- v5 applicability not established. Separate port/changelog if maintainers request and source compatibility is verified.

## Next decision and stop rule

1. Final FXAA official GL retry passed; freeze exact head 63832766a87a96a663d75f16bc01140ac25e7683. No further CI reruns without new evidence or source changes.
2. Keep publication on hold. Issue #2090 maintainer indicated intent to include earlier compact fix in 5.14, not approval of these independent candidates. Actual release inclusion not established.
3. No new speculative correction program until useful new evidence, a maintainer request, or explicit owner direction. Recheck upstream base and duplication before any authorized submission.
4. If physical GPU qualification is requested: compare pinned original and exact final source on same hardware/backend, with warm-up and balanced order, fixed resolution/scene/settings, GPU timestamps if supported, separate CPU submission/compile/readback metrics, raw samples and driver/adapter metadata. Do not treat hosted software timings as physical GPU data. No access to owner's local GPU from this connector.
