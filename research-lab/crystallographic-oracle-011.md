# MOL-CRYSTALLOGRAPHIC-ORACLE-011 — 2026-12-06

Status: exact-setting implementation comparison passed; broader compact-name interpretation is NOT qualified for production.

## Method and reference limits

Gemmi 0.7.5 stable documentation: https://gemmi.readthedocs.io/en/stable/symmetry.html#space-group-table and https://gemmi.readthedocs.io/en/stable/symmetry.html#spacegroup . Gemmi resolves bare R names to H by default; optional prefer="R" or explicit :R and cell angles resolve setting. Hall notation describes affine operations for an exact setting. Gemmi and Molstar tables share upstream CCP4/syminfo data provenance, so comparison is between distinct computation implementations, not independent source-data validation. No assumption of external human review.

Branch lab/crystallographic-oracle-011, commit 34414ca6b9728347059728b78d4748d974073efc, based on 621bdb5b9b6a2706219683897e5d5a1b3ffe4ba1. Three added files: generator research-lab/oracle/hall.py, test packages/model/src/formats/structure/_test/cif-core-hall-lab.test.ts, bounded read-only workflow .github/workflows/lab-crystallographic-oracle-011.yml. No production code change relative to experimental parent, no modification to narrow PR #1. Parse raw tuples including Hall and basisop, compare each parsed reference identity to runtime table. Gemmi independently evaluates each supplied Hall string. Compare full rotation matrices and translations modulo lattice vectors at denominator 24, operator count and uniqueness, and ITA lookup when available. This does not independently verify each Hall symbol was originally assigned to the correct H-M name.

## Executed evidence

Run https://github.com/Addey34/molstar/actions/runs/47621564247 job 145993584741: generator parsed 540/540 settings; comparison step succeeded, 1 aggregate Vitest test passed. Report settings=540, agreement=540, findings=[]; 554 unique alias keys categorized as 469 default-name agreement, 7 explicit-R operation matches, 78 unrecognized compact names whose intended Molstar Hall operation sets match Gemmi Hall evaluation, unresolved=[] under these computational categories. Artifact 15975433669, 42414 bytes, upload successful; logs verified, archive not independently unpacked. Do not describe 78 unrecognized aliases as independently name-validated; neither Hall input from Molstar nor preferred R chosen to align establishes user-intended setting. Seven R names remain semantically ambiguous across conventions despite unique internal keys. Prior result 469/554 direct-name agreement is unchanged.

## Decision

Keep broad resolver isolated. Before admitting more aliases, test valid H/R cells with explicit angle-aware reference, assess compatibility with established numeric precedence and explicit Hall/operation fields, distinguish geometric evidence from a policy change. The 78 extended H-M aliases need independent nomenclature evidence or explicit exclusion, not merely shared-table Hall agreement. Preserve original exact-name behavior unless separately justified and approved. 33 collisions still rejected in experimental branch. Narrow PR #1 remains draft at 9124fc0bc241bcc76dfb6071b18362e3e0bdcf38; its full native medium failure remains open. No upstream submission, no changes to master, no local PC, no extra paid service intentionally used.
