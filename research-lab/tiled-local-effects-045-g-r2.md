# 045-G R2: audit correction

The first campaign rendered all cases, but the Python audit incorrectly used case and mode only: both reference WebGL2 and target WebGPU emit spatial diagnostics. The original run contains 32 unique case/role/mode records. Verified from job 146424143950 that all expected keys, bucket sums, hashes and grid counts are present. Fix the role key, retain both backends and repeat. No rendering, thresholds or scenarios changed.

WebGPU CAS+FXAA (12 iterations) at maxSide 128: default overlap 31, 101 differing pixels; max overlap 48, 103. At 192: 72 -> 118; at 256: 6 -> 81. All these differences are >16 px from an internal outer boundary in the max-overlap renders. More overlap changes the grid; no claim that margin is categorically irrelevant. Next investigate pre-CAS input precision and amplification, not widen overlap indiscriminately.
