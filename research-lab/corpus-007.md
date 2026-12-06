# MOL-SCIENTIFIC-CORPUS-007 — 2026-12-06

Status: expanded campaign launched; results pending. No new contribution-source changes.

## Official contribution CI

PR #1 fork-only draft, exact HEAD 9124fc0bc241bcc76dfb6071b18362e3e0bdcf38; upstream base fa0d097489b12414edc2809e735a5d0ead2b3867 remains unchanged. Build run https://github.com/Addey34/molstar/actions/runs/47619358875 completed with 8/9 successful jobs. Formatting/lint, four quick shards, declarations, build and Dawn passed. Dawn 2718 passed, 13 skipped, 306 files passed, 1 skipped. Medium native GL failed with 1138 passed, 1 failed, 1079 skipped: packages/struct/plugin/src/features/export/_test/image-gl.test.ts, radialGradient background spans the frame, not each tile: tiled equals untiled; observed metric 1181 vs threshold 262.144. Prior medium job 145986083142 passed the same test and 1139 tests overall, on HEAD differing only by changelog text. No established causal link to CIF fix; no waiver; reproduce independently on baseline and candidate before classifying. Prior Dawn job still running at last inspection. Do not retry whole CI blindly.

## Real fixture and independent reference

Existing upstream data/examples/867861-core.cif, Git blob aa77d962c74517ca7f4d83f5e008ad91c0cbe490, CCDC 867861, audit DOI 10.5517/ccy42jn, publication DOI 10.1002/chem.201202070, provenance/access notice in file. Contains compact P-1, two explicit symmetry operations, triclinic cell and fractional coordinates with uncertainties. Use existing file in-place for testing; no additional republication or raw/derived real-coordinate artifact. Dataset usage rights not independently confirmed beyond upstream inclusion and file notice; no broader licensing claim. Gemmi reads CIF and computes reference volume and coordinates, compared by unique atom labels; assert group 2 and operator count. Synthetic 20-case corpus retained. Real dataset is one existing example, not a representative corpus of all CIF inputs.

## Mutation and stable checks

Branch lab/scientific-corpus-007 from oracle branch 90f2b2bf13f08aee2b12d9284dfb4c7dcf48720d; commit 6e0233f065a80609edc74602aa50fca22791fb40. Run https://github.com/Addey34/molstar/actions/runs/47619853857 in progress at launch verification. 15-minute cap, read-only permissions, no secrets/deployment/paid runner.
- Compare corrected v6 to Gemmi on 20 synthetic cases and existing real fixture.
- Run original nine regression cases green, then remove alias or map P-1 to P 1 in disposable runner checkout. Require exact expected three failed and six passed named tests, assertion failures not infrastructure errors, restore source and verify diff. This is a targeted two-mutant challenge, not exhaustive mutation coverage.
- Install published molstar@5.13.0 in isolated npm directory (ignore scripts; exact direct version; transitive resolution not prelocked, capture generated lockfile), compare same 21 cases and report field-level match/mismatch. Hypothesis 9 mismatches and 12 matches; unexpected results fail the check. This tests published stable package, not stable backport. The stable comparison checks operator counts, not full operators. Distinguish tool failure from numerical failure.
- Archive synthetic references, provenance hashes, mutation reports, stable summary/lockfile; do not archive actual real fixture or its coordinate reference. Gemmi 0.7.5 wheel hash recorded, not independently pinned digest.
- No changes to clean PR HEAD or master; no upstream submission. No PC use or extra paid service intentionally used.

Next: inspect raw logs and results. If any check fails, determine whether engine, oracle, mutation report schema or environment caused it. Independently validate the medium GL anomaly; prepare clean contribution only after gates and owner approval. Do not imply the original #2090 reproduction is known.
