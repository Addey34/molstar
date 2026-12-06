# MOL-CANDIDATE-003 — CIF Core / issue #2090

Status: synthetic cell-collapse defect reproduced on v6; reporter's exact case unconfirmed; no fix.

## Sources

- https://github.com/molstar/molstar/issues/2090 — open, no assignee/comments returned. Reports changed apparent atom size and missing unit cell after 5.6.1. The linked CodeSandbox and API could not be fetched via web; exact input and API calls unknown.
- https://github.com/molstar/molstar/compare/v5.6.1...v5.7.0 — 72 commits, reviewed relevant diffs.
- Compared unitcell.ts in eight tags v5.6.1 through v5.13.0 (file identical through v5.11.0, then getUnitcellData accepts Cell instead of Symmetry from v5.12.0). This later signature change does not explain an early v5.7.0 regression.
- Between v5.6.1 and v5.7.0, hierarchy preset, structure builder, mmCIF model reader, symmetry property, spacegroup construction, physical size theme, and structure-representation-params helper had identical blob SHAs. CIF Core reader changed; vertex-size support also changed. These observations are not proof that all underlying dependencies or runtime behavior stayed identical.

## Specific hypothesis

src/mol-model-formats/structure/cif-core.ts changes H-M name normalization from replace('-', ' ') to replace('_', ' ') and adds alternate-name field support in v5.7.0. Numeric group takes precedence when defined. For legacy name P-1 with no numeric field:
- v5.6.1 statically maps P-1 to P 1 (incorrect symmetry for inversion group 2, despite preserving the supplied cell dimensions).
- v5.7.0 leaves P-1 intact; the old exact name map contains P -1, not compact P-1. SpacegroupCell.create returns Zero [1,1,1] if lookup fails, and CIF Core uses that cell's fractional-to-Cartesian transform for atom positions. tryCreateUnitcell skips Zero.
- This could account for both symptoms in #2090 if the reporter uses CIF Core and that spelling without a numeric group; not confirmed. Do not treat legacy output as scientific truth.
- v5.13.0 retains CIF Core normalization. On v6 baseline fa0d0974, packages/model/src/formats/structure/cif-core.ts still applies it. packages/core/src/math/geometry/spacegroup/tables.ts uses exact name Map lookup; generated syminfo entry for group 2 lists P -1, not P-1. Existing packages/model/src/formats/structure/_test/cif-core.test.ts fixture actually contains P-1, but only checks CIF frame/schema extraction, not trajectory geometry.

## Synthetic probe

Branch lab/cif-core-2090 starts from official baseline fa0d097489b12414edc2809e735a5d0ead2b3867. Test-only commit 1d719d133a8a3222789cd3491e70bb71a7aa9f20. Workflow commit 6145ccf6be314f1c1612d12b03f910825ec50dc0. No production source changed.

Test file packages/model/src/formats/structure/_test/cif-core-lab-2090.test.ts checks independently constructed CIF inputs, differing only in group representation: numeric 2, spaced P -1, compact P-1 (observed spelling in upstream fixture). Orthogonal cell lengths 10,20,30 angstrom; two synthetic carbon atoms. Reference first fractional coordinate (0.2,0.3,0.4) maps to (2,6,12) angstrom. All three are expected to retain the cell dimensions and represent inversion group 2 with two operators. This is an exploratory test of intended alias equivalence; confirm CIF dictionary and maintainer naming expectations before upstream change.

Run https://github.com/Addey34/molstar/actions/runs/47618435417 queued at observation. CPU-only, standard runner, 10-minute cap, frozen install, existing and new CIF Core tests, read-only permissions. Combined Dawn run 47618011178 still in_progress when checked; two independent remote jobs may overlap briefly, not on the user's PC. No deployment, no paid runner, no upstream action.

## Next decision

Read both job logs; verify controls passed and compact probe failed in expected assertion (rather than setup or parsing failure) before declaring reproduction. If controls fail, repair fixture, not engine. If compact probe passes, revisit static interpretation. If reproduced, seek exact naming convention and existing normalization helpers; inspect upstream work and check whether stable release vs v6 differs. Avoid globally removing minus signs or mapping unknown groups to plausible-looking symmetries; preserve scientific semantics and distinguish unknown inputs. No upstream submission without owner approval and policy confirmation.


## Executed result

Run 47618435417, job 145983788002: failure at test step; setup and frozen dependency install passed. Existing parser tests frame/schema passed; numeric group 2 and spaced P -1 passed all cell, operator and coordinate assertions. Compact P-1 emitted "Unknown spacegroup 'P-1', returning a 'P 1' with cellsize [1, 1, 1]" and failed at cell-size assertion: expected [10,20,30], got [1,1,1]. Total 4 passed, 1 failed, 2 files, no skips reported. Compact-case downstream coordinate assertions were not reached; do not claim those measured. This is a reproduced end-to-end parsing defect for the synthetic input, independent of graphics; attribution to #2090 remains unconfirmed. No source fix or upstream PR.

Evidence: https://github.com/Addey34/molstar/actions/runs/47618435417/job/145983788002 . Next: verify naming conventions, assess exact-first alias resolution with no ambiguous matches, ensure no loss of inversion signs or alteration of numeric precedence, and qualify a minimal fix on an isolated branch before proposing upstream. Also test actual coordinates on compact input explicitly, nonorthogonal cells, alternate-name field, and genuine unknown names without conflating them with valid aliases.


## MOL-CIF-CORE-004 — reference and candidate

IUCr reference https://www.iucr.org/__data/iucr/cifdic_html/2/cif_sym.dic/Ispace_group.name_H-M_ref.html lists P -1 as group 2; historical CIF definition https://www.iucr.org/__data/iucr/cifdic_html/1/cif_core.dic/Isymmetry_space_group_name_H-M.html requires appropriate spacing and cautions that a symbol alone may not resolve setting/origin. Existing upstream fixture uses P-1. Static scan of 540 generated entries yields 587 whitespace-stripped keys and multiple keys shared by distinct entries (e.g. Pnnn, P4/n); avoid global compaction or generic alias resolution. Narrow correction only in CIF Core name path: P-1 -> P -1; keep numeric precedence, existing underscore behavior, other names and unknown fallback unchanged. Does not endorse unknown fallback scientific correctness; separate design issue.

Expanded baseline commit 045a3713ed45bd4a304e7f5a7b35384c692b6f45: https://github.com/Addey34/molstar/actions/runs/47618845736. 8 passed, 3 failed (compact legacy field, alternate field, nonorthogonal case). Soft assertions confirm actual Cartesian values ~[0.2,0.3,0.4] instead of [2,6,12] for orthogonal input, group 1 rather than 2, one operator instead of two, absent inversion. Nonorthogonal cell gamma=60 has actual volume 1 instead of 5196.152422706632 and actual Cartesian ~[0.2,0.3,0.4] instead of [5,5.196152422706632,12]. Numeric, spaced, underscore, numeric precedence, P 1 and unknown controls passed. Broader suite skipped after expected failure.

Candidate commit 15afb7158f0d3e74f70872241e964f52a9bbc5b0 on lab/cif-core-2090 (only production change is targeted name recognition and author header using public noreply identity). Same tests and broader model structure-format/core symmetry test selection. Run https://github.com/Addey34/molstar/actions/runs/47618871603 — in_progress at initial observation. No upstream submission. Before clean contribution branch, integrate tests into existing test file or appropriate dedicated file, check format/lint/types, add required changelog entries, confirm authorship disclosure and maintainer policy, and review exact reporter case if accessible. Master unchanged.

### Candidate execution completed

Run 47618871603, job 145985177885, success at exact candidate commit. CIF tests 11/11 across 2 files (9 exploratory cases, 2 original); broader format/symmetry selection 104/104 across 22 files, includes the first selection, so counts are not additive. No skips reported. All 3 previously red cases now pass unchanged, including coordinates, operators and nonorthogonal volume assertions. This qualifies the narrow synthetic fix at targeted scope only. Formatting, lint, declarations, full quick/medium suites, stable v5 backport and external scientific/maintainer review not yet performed; original #2090 case remains unconfirmed. Combined Dawn failure separate and unchanged. No upstream submission or master modification.
