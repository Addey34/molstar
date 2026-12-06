# Issue #1952 — independent evidence verification

Status: clean-upstream reproduction confirmed; not submitted. Parent reproduction f94033880286c53ad0de034642c672004d941c56; CI 47635173017 job 146036537825, artifact 15981129141. Downloaded ZIP SHA-256 `c30bc2ce7383e10e7d2c4eb3e411b6be93518a84061afe27866569feab796a63` (1,294,042 bytes) matches GitHub metadata; ZIP CRC check succeeds. Exact 48 target PNG inventory, all 384×384 RGBA after decoding. Source blobs 57e075e04f42d1d641e2b204ac1b6ed32ffc9045 and b34e016d2453972fbcd842f6f3cf4dd0ea924d1b. Independently recomputed all eight comparisons from actual PNGs, not just CI text.

| Backend | Background | Strength | Edge pixels | Signed RGB mean (levels) | Max RGBA before | Max RGBA after |
|---|---|---:|---:|---:|---:|---:|
| WebGL2 | white | .4 | 723 | -17.065006916 | 21 | 0 |
| WebGL2 | white | .8 | 723 | -33.347164592 | 42 | 0 |
| WebGL2 | black | .4 | 723 | +17.065006916 | 21 | 0 |
| WebGL2 | black | .8 | 723 | +33.347164592 | 42 | 0 |
| WebGPU | white | .4 | 731 | -16.849521204 | 21 | 0 |
| WebGPU | white | .8 | 731 | -33.288645691 | 42 | 0 |
| WebGPU | black | .4 | 731 | +16.849521204 | 21 | 0 |
| WebGPU | black | .8 | 731 | +33.288645691 | 42 | 0 |

All 8 post-intervention full-frame comparisons exact, totaling 1,179,648 pixel comparisons; all 8 baseline/experiment control pairs and material pairs exact. Edge mask is grayscale control coverage .05<c<.95 (with grayscale check on material). Signed error is overlay minus material grayscale RGB mean. The actual engine includes color encoding, rounding and sample weights; the simple covariance model is restricted.

## Durable crop atlas

![Four-by-four crop atlas](crops.png)

PNG is 256×160 (16 tiles, each 64×40, native pixels, no resampling). Rows: WebGL2 white, WebGL2 black, WebGPU white, WebGPU black. Columns: original overlay, original material reference, experimental overlay, absolute max-channel RGBA error multiplied by four (clamped). All crops from dimStrength .8 at x=222,y=107, same region across each comparison. RGB in first three crops is grayscale and alpha is 255, verified before storing as grayscale. Error visualization is intentionally amplified, not a rendered image. Expected PNG SHA-256 `047a8c90cdca1ef9adca6ff3da77f6b432b2b192d427b3bf137e8842c6ab6b81`.

## Limits and publication gate

032 rejection stands: no default production patch justified, no SMAA/temporal fix claim, no hardware speed claim. Full ZIP expires 2026-12-20; durable crops and independent numerical results retained here. The other R2/R3 archives have not been independently reprocessed. README upstream welcomes contributions; no explicit AI-specific policy found in the files consulted (CONTRIBUTING variants and PR template unavailable). #2090 has one published comment and no maintainer response at the 09:51 UTC read; fork PR #1 is draft against the fork, no upstream PR found by author search. #1952 open, no comments at read. Respect the earlier request for maintainer preferences before further upstream contact. Final comment draft prepared, not posted. No new issue, PR, workflow or engine changes; this is an evidence-only branch.
