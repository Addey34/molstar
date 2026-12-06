# MOL-REGRESSION-INTELLIGENCE-008 — 2026-12-06

Status: scientific corpus closed successfully; paired native GL experiment running. Contribution PR remains a fork-only draft.

## Confirmed evidence

Corpus rerun 47620014018 (job 145988746078) success, 21/21 Gemmi cases, real 121 labels and 363 components, positive control 9/9, both targeted mutants killed with exactly predicted named failures (3 and 2). Published stable v5.13.0 matched 12/21. See corpus-007.md. No changes to clean PR.

Official CI 47619358875 at contribution HEAD 9124fc0bc241bcc76dfb6071b18362e3e0bdcf38: 8/9 jobs successful. Medium native GL job 145986691211 failed radialGradient tiled/untiled comparison at 1181 divergent pixels vs 262.144 threshold. Prior same-engine candidate ad9afac90640b5e740f038423dcb4ee079cc2017 medium job 145986083142 passed. Only changelog entries differ between those heads. Exact upstream baseline still fa0d097489b12414edc2809e735a5d0ead2b3867. No attribution to CIF change or established root cause.

Source: packages/struct/plugin/src/features/export/_test/image-gl.test.ts and image-cases.ts. Seven medium cases share a scene and native GL backend, afterAll emits timings/seams/peaks with STRUCT_IMAGE_REPORT=1. compare() counts pixels with any channel difference >1 and maximum count on a row or column; expectNoSeam caps them at 0.1% and 16 respectively. The observed failed pixel threshold alone does not distinguish an actual seam from scattered differences. Preserve both metrics; do not weaken thresholds or label flaky without evidence.

## Paired experiment

Branch lab/regression-intelligence-008 based on exact clean contribution HEAD, workflow-only commit 75b8cd32832c77d1e67ea25027a0481565ff13cb. Run https://github.com/Addey34/molstar/actions/runs/47620179642 in progress; job 145989263214 passed environment and dependency/native GL setup. One standard public Linux runner, read-only token, 20-minute job limit, 120s per test invocation plus grace. Node 22.23.5, pnpm 12.15.0, frozen dependencies. Assert baseline/candidate objects present and no differences to lockfile, native runner script, graphics and struct/plugin. Alternate order baseline/candidate, candidate/baseline, baseline/candidate; six trials, one worker, separate process/Xvfb per trial. Execute whole official image-gl file rather than isolated radialGradient only to retain within-file state. Check exact seven test results, no skips, expected exit status, report radial result and full raw diagnostics/JSON. Preserve environment, status and summary (14-day artifact). No engine modification, no PR update, no upstream action.

This paired experiment reduces environment differences but does not reproduce full medium-suite contention, process reuse across other files or all runner hardware. A six-trial pass does not prove that the earlier failure is resolved. If baseline fails, investigate shared rendering behavior independently; if only candidate fails, inspect indirect model impact and reproduce; if both pass, record non-reproduction and consider bounded full-medium baseline run with telemetry. If the experiment checker fails, inspect actual logs before concluding. Keep independent Dawn worker aborts separate; current clean PR Dawn job passed, not proof of a fix.

Resource policy: use targeted official tests, one bounded job, no new paid service or local PC. No broad infrastructure expansion until measurable need. Owner approval and maintainer policy gate remain mandatory.
