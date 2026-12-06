# MOL-SCIENTIFIC-COMPATIBILITY-014 — 2026-12-06

Status: differential campaign running at initial observation; broad prototype not qualified.

Branch lab/scientific-compatibility-014, commit 1eae7f297989a9d7510db79d88abef9a0a68525b, parent e8cce7a5ed2fe58af79344a93f09f3078b4257e2. Workflow https://github.com/Addey34/molstar/actions/runs/47623006787 job 145998123957. Standard runner, frozen pnpm dependencies, pinned Gemmi 0.7.5, 12-minute cap. Generator and install passed at inspection. No production source changes. Disposable checkout swaps only cif-core.ts from exact upstream fa0d097489b12414edc2809e735a5d0ead2b3867 and prototype e8cce7a5; restores original and checks diff. This is a source-isolated differential, not two complete release builds.

## Coverage

15 synthetic cases generated using Gemmi Hall operations and cell conversion: exact/compact legacy names, explicit Hall, operation order and integer translation equivalents, missing numeric/full-name/Hall fields, ITA 48 origin choices 1 and 2, three perturbed H cells and one exact H cell. Perturbed cells intentionally explore a policy/tolerance question, not an assertion that all noisy cells should be accepted. Real existing CCDC 867861 fixture checked by immutable blob SHA aa77d962c74517ca7f4d83f5e008ad91c0cbe490; aggregate count/group/volume only here (previous lot 007 checked coordinates). No new real dataset or redistribution of raw coordinates. Other repository CIF fixtures largely use macromolecular schema; do not claim broad real CIF Core coverage.

## Measurement

7 blocks of 20 trajectory constructions after 5 warmups per variant, pre-parsed CIF, median/min/max; timings include model creation, not isolated resolver CPU. Three variants: legacy P1, Hall-only P-1, operation list P-1. Compare on same runner, separate processes, fixed upstream-first order. Explicit paths on upstream may return incorrect fallback, so latency ratios are not equivalent work; no performance regression threshold or memory measurement in this initial probe. First real fixture elapsed time is exploratory, not a controlled cold benchmark. Reports include acceptance and correctness separately. Workflow success means diagnostics completed, not that every case passed. Need inspect results and distinguish engine defects from oracle, intended policy and measurement limits. No upstream submission or change to clean draft PR #1/master. No extra paid service intentionally used, no user PC.
