# MOL-GRAPHICS-CONSOLIDATION-031 — 2026-12-06

Status: evidence consolidated from original run logs, no new execution, no production changes and no upstream post. Verdict: CONTROLLED_CAUSE_CONFIRMED_ARCHITECTURE_NOT_QUALIFIED.

## Evidence ledger (latest attempt 1 per campaign)

All runs below belong to Addey34/molstar. A green run is not a universal correctness claim. Artifacts have limited retention; this ledger records key numerical outputs and links, not a replacement for raw images.

| Lot | Run ID | Job ID | Outcome |
|---|---:|---:|---|
| 020 | 47628906525 | 146016636638 | success, audit artifact 15978573190 |
| 021 | 47629165086 | 146017454010 | success, coverage |
| 022 | 47629555794 | 146018688557 | success, composition model |
| 023 | 47629993642 | 146020090332 | success, exact controlled intervention |
| 024 | 47630318238 | 146021122998 | failure in baseline; experiment not executed |
| 025 | 47630647579 | 146022182617 | success, SMAA analytical model |
| 026 | 47630814167 | 146022698059 | success, temporal diagnostic |
| 027 | 47631151303 | 146024188145 | failure, baseline convergence |
| 028 | — | — | CPU prototype only, recorded branch HEAD 7845febc74c7184ebb51d235d7c2c15a4c3fe327 |
| 029 | 47632008305 | 146026482268 | success, 6/6 tests |
| 030 | 47632482052 | 146027976610 | failure, convergence, zero measured blocks |

## Reproduced numerical log observations

021: multisample edge mean absolute normalized error 0.1307731945 (723 pixels, GL2), 0.1305437086 (731 pixels, GPU); max 0.1647058824 = 42/255 both; interior/background zero. SMAA edge mean ~0.0174, max 9/255; off no partial edge population. 022: sign reverses with background (white positive, black negative), at strength .4 mean magnitude 17.0650 GL2 /16.8495 GPU, at .8 33.3472/33.2886; mean bias-model residual below .785 and maximum below 1.765 in all eight controlled combinations. Causal interpretation: averaging base and coverage separately loses correlation; overlay formula at each sample is premultiplied composition. For uniform overlay color D, mask opacity m and base C: E[(1-m)C+mD] versus (1-E[m])E[C]+E[m]D differ by covariance of m and C; no universal recovery from the two means alone. 023 source swap d1590a8b5c64633df3a6e04e34499247e3279592: all eight combinations (two backends, two strengths, two backgrounds) full image differences zero versus material reference, 147456 pixels per image, control and material invariants zero; edge mean before 16.8495–33.3472, max before 21–42. Scope synthetic fixture; not proof for arbitrary effects, interaction or real molecular scenes.

025: high black contrast GL2 actual overlay/material mean 24.0267; linear-mask counterfactual 40.9564; fixed-weight pre-AA numerical model .33992. GPU 23.8387/40.7905/.33611. Low contrast color partial pixels zero while mask edge population 1275 GL2/1271 GPU. Decoding mask gamma alone cannot unify contrast-dependent weights. Fixed-weight counterfactual is not an implemented shader correction.

026: 24 fixture/backend executions; signed edge means at level 2 white/black GL2 +33.0429/-33.3098, GPU +33.1163/-33.2462; level 4 GL2 +26.1527/-26.2785, GPU +26.3688/-26.4796; max abs 40–41, model residual means .3498–.5787. More samples do not remove bias; only original temporal engine studied.

029: all six tests passed. Nine size-cycle exports, reported pass bytes 262144 at 64x64 and 491520 at 96x80, all nine zero after release, seven repeat-size comparisons exact RGBA. Restore and post-release comparisons both exact, texture count 71 at logged checkpoints. Pass accounting, not driver VRAM. Fake timers and synthetic scene; no proof of all view/context lifetime behaviors.

028: prior recorded 12/12 CPU cases, 36/36 exact Float64 comparisons, 7 accepted caches/5 safe fallback; silhouette retained fraction .37109/.22095/.19824 for N4/16/32. No GPU or actual molecular sparsity qualification; fallback model compares direct streaming with itself, no speed benefit established.

## Failed gates and corrective priorities

024: original source tested first; 30 target/profile cases, 2 failed cross-backend visual comparisons (transparent-layer-marked 166 differing pixels; alpha-thickness 359). Shell fail-fast stopped before experimental source swap and skipped invariant comparison. Not an intervention regression. Preserve baseline failures and execute both variants independently, compare same backend A/B and unchanged controls; record any existing cross-backend difference separately; do not make a blanket tolerance relaxation. Need complete 60-case evidence.

027: baseline run failed all 12 target/profile cases, with Did not settle after marker actions and forced redraws (64 ticks); experiment never executed. No inference that candidate broke redraw. Prior run also failed. Source Canvas3D.wantsDraw includes marking.needsMoreSamples, pending marks, animation, interaction, camera and other work, so timeout alone does not establish cause. Need instrument exact reasons, actual frame kinds, progress and deterministic clock, bound time as well as ticks, retain failure if rendering never settles; validate baseline before A/B. Do not equate no frame event with global idle.

030: 4/4 tests failed convergence, no measured blocks; first A warmup at 128/off drew scene, changed 3982 pixels; its timing is excluded and unqualified. Same convergence failure in reset or trial in headless harness. Need resolve 027 shared issue first; only then replay ABBA. No speedup claim.

## Decision and next gate

Do not merge 023 as a universal correction. Do not implement GPU sparse cache before real-sample variation/cost; do not propose mask gamma-only patch. Retain 023 as causal reference, separate SMAA from multisampling. First next work is 031-R1 diagnostic recovery: establish a fair baseline with detailed convergence-state evidence; replay 024 with non-short-circuit evidence capture and explicit baseline failures; then 027 and 030. Only if qualification succeeds choose minimum viable correction for the verified affected mode and compare behavior with current upstream exact commit. For actual hardware and structures use upstream benchmark framework. A narrow upstream issue describing reproducible defect, with exact version, commands, synthetic images and caveats, may be appropriate after verifying current upstream overlap and reproducibility on clean upstream; no new contact now. No production modification, no reruns, no cost or billing audit. This is a read-only evidence review plus documentation branch; raw artifact ZIPs not independently reprocessed, 028 taken from saved registry, and no new hardware tests.
