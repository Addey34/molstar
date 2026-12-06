# Mol* research engineering laboratory

Fork-only working record. Not an official Mol* policy, scientific endorsement or upstream deliverable.
The upstream `AGENTS.md`, package-specific rules and maintainer decisions take precedence.
Keep `master` as an upstream mirror; never merge this laboratory branch into an upstream contribution.

## Foundation 000 — 2026-12-06

- Upstream: https://github.com/molstar/molstar
- Baseline commit: `fa0d097489b12414edc2809e735a5d0ead2b3867`
- Baseline tree: `ccaf953f8facb62915072f483595b1ffc386a617`
- Fork master and upstream master matched at inspection.
- MIT license; preserve attribution. Respect the contribution template, source headers, package boundaries and upstream formatting.
- v6 workspace under development; distinguish it from the deployed viewer and stable release.
- Node >=22.13; pnpm 12.15.0; official CI uses Node 24 except native GL and Dawn on Node 22.
- No project code changed or independently tested in this foundation step.

### Observed upstream CI

[Build run 47576214429](https://github.com/molstar/molstar/actions/runs/47576214429), exact baseline: 8 jobs passed, WebGPU tests (Dawn) failed.
[Failing job 145850010014](https://github.com/molstar/molstar/actions/runs/47576214429/job/145850010014).
In `packages/plugin/headless/src/_test/webgpu-update-hold.test.ts`, test "wait for the pipelines the update needs instead of skipping its draws" reports expected 6 to be 4. 2716 passed, 1 failed, 13 skipped in that job. Root cause and repeatability not established. Do not waive, widen the assertion or label as flaky without evidence. Recheck upstream before investigating.
Fork workflow availability not verified; direct workflow API returned 404. No workflow enabled, dispatched or modified.

## Operating contract

- Chat-assisted engineering and review; no claim of independent reviewer or scientist validation.
- Zero additional spending target. Prefer existing upstream tests, fixtures, CI and harnesses; no redundant framework until a measured gap justifies it.
- Read-only discovery first; review active issues/PRs, current branch and affected package specifications before code changes.
- Branch each contribution from a fresh recorded upstream SHA, never from laboratory work. Preserve clean, minimal diffs.
- No automatic upstream issues, pull requests, reviewer requests, publishing or deployment. Owner approves external submissions and accurately discloses AI assistance. Confirm any applicable AI policy first.
- Only public, licensed or synthetic fixtures; no patient data, private records, secrets or local machine diagnostic dumps.
- Scientific correctness precedes speed. Record source, units, coordinate conventions, invariants, tolerances and limitations. Require domain review when interpretation changes.
- Distinguish static analysis, executed tests, software rendering, real GPU, and scientific validation. Never claim an unexecuted check passed.
- Performance: compare identical workload, input, backend and configuration; record raw samples, warmup, variation, resource usage and exact commits. No real GPU performance claims from software rendering.
- Keep CI permissions minimal, no secrets, no untrusted PR execution with elevated privileges, bounded runtime/concurrency and no paid runners. Review workflow side effects before enabling.
- Track each candidate with upstream SHA, observed problem, reproduction, competing work, expected benefit, test coverage, result and unresolved risks.
- Stop on uncertainty about public API or scientific meaning; discuss with maintainers through an owner-approved submission.

## Next milestones

1. MOL-DISCOVERY-001: map v6 and stable release boundaries, graphics and data layers, specifications, upstream contribution policy, existing test/benchmark tooling and active work.
2. MOL-QUALIFICATION-002: establish remote execution on an isolated branch; verify fork workflow access and baseline failure before introducing any new harness.
3. MOL-SCIENCE-003: public reference corpus and numerical/structural invariants; reuse upstream fixtures first.
4. MOL-OPPORTUNITIES-004: rank reproducible gaps by researcher benefit, evidence, upstream overlap and cost.
5. MOL-CONTRIBUTION-005: one minimal independently reproducible candidate, owner-reviewed before any upstream submission.

Status: foundation recorded; baseline red; fork execution and AI contribution policy unresolved.
