# MOL-SPACEGROUP-RESOLUTION-010 — 2026-12-06

Status: internal compatibility audit completed; independent gate failed on 85 unresolved aliases. Broad resolver not qualified. No change to clean PR #1.

## Table inventory

Exact upstream fa0d097489b12414edc2809e735a5d0ead2b3867. Static scan of generated syminfo.ts: 540 entries, 620 name occurrences, 597 distinct exact names, 587 keys after removal of ASCII spaces, 554 keys uniquely owned by one raw entry and 33 shared by distinct entries. No compact key is already an exact name in this table. No collision crosses ITA group numbers, but different entries can represent different settings/origins (e.g. Pnnn, P4/n, Fd-3m). Every unique key's entry has a canonical name that round-trips via existing exact resolution, according to static reconstruction of the two-pass precedence. This is not a scientific equivalence proof.

## Experimental branch

lab/spacegroup-resolution-010, commit 621bdb5b9b6a2706219683897e5d5a1b3ffe4ba1 from screen-009. Source experiment restricted to CIF Core name path; retains original numeric precedence and underscore normalization. Exact existing lookup first, only compact no-space input is eligible, lazy map built once from SpacegroupData, conflicts marked null, canonical name must round-trip to same entry, unknown and ambiguous names unchanged (existing warning/fallback). No core API change or production dependency. Do not treat unknown-cell fallback as scientifically safe. No general normalizer or Unicode stripping. This is a broader compatibility policy needing maintainer agreement; not part of PR #1.

Independent reference generator Gemmi 0.7.5: https://gemmi.readthedocs.io/en/stable/symmetry.html . Compare full affine operators (3x3 rotation and translation, normalized modulo lattice translations using denominator 24), not just count or sample at one point. Record unrecognized names, number/operation mismatches. Do not automatically choose Gemmi or Molstar on disagreement. The audit uses identical nondegenerate orthogonal algebraic cell for all groups to isolate name resolution, not physically valid crystal geometries for every system.

Workflow https://github.com/Addey34/molstar/actions/runs/47620973337 in progress at launch. Reruns 14-case screen; checks 597 exact names against existing exact-resolution behavior, 554 unique compact keys against canonical counterpart and Gemmi affine sets, 33 collisions against original rejection path. No assumption all controls pass; the audit is itself a new harness, verify raw logs. Independent discrepancy is a gate failure, not a bug verdict. 15-minute cap, standard runner, read-only, no deployment, frozen pnpm dependencies, pinned Gemmi release (wheel SHA recorded, not independently preverified). No local PC or extra paid service intentionally used.

## Graphics closure at targeted scope

Run 47620558110 at workflow commit 433c15bf26b750b2a2112f7488b9988191ad6345 succeeded. Logs show six complete paired trials, each seven medium tests passed and three heavy cases excluded. All radial tests passed. Combined with first campaign: 84 executed tests, 12 trials, no observed rendering failure in isolation. Artifact 15974434343, 16242 bytes, successful upload verified. Official full medium failure at PR HEAD remains unresolved; no waiver and no full qualification. Further investigate only bounded full-lane context; avoid repeated full CI without evidence.

## Next gate

Read exact run results. If discrepancies appear, classify naming differences, origin/axis conventions, unsupported aliases, or existing engine behavior; do not broaden production acceptance solely from unique table keys. Keep narrow PR separate and in draft. No upstream submission without owner approval and policy confirmation.

## Executed result

Run 47620973337, job 145991729721, overall failure on final independent gate. Setup and generator succeeded. Seven-group screen 14/14 passed, including six formerly failing compact spellings. Exhaustive audit completed all 597 exact names, 554 unique compact keys, 33 ambiguous keys. All exact behavior comparisons, canonical roundtrips, geometry and rejection assertions reached completion. Independent operator set comparison: Gemmi recognized 476/554; 469/554 agreed on ITA number and full affine sets modulo lattice translations, 78/554 not recognized by Gemmi (many extended H-M aliases), 7/554 recognized with differing affine sets: R3, R-3, R32, R3m, R3c, R-3m, R-3c (Gemmi returned H settings). No ITA-number disagreement reported. The 85 unresolved cases intentionally fail the gate. This is not 85 proven engine bugs: distinguish name coverage and H/R conventions. A unique alias can still inherit the table's existing origin-choice precedence; no blanket scientific endorsement. Artifact 15976075119, 23580 bytes, logs and upload metadata verified. Next: compare exact canonical names and explicit H/R settings, use independently identified Hall/basis conventions for extended aliases, evaluate cell-aware behavior and potential setting ambiguity; keep broad experiment isolated. No change to PR #1 or master; no upstream action.
