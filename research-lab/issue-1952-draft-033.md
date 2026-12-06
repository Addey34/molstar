# Draft for upstream issue #1952 — NOT POSTED

Hi! I investigated the coverage-compositing hypothesis described here using a small synthetic scene (a selected box and unmarked, unlit spheres, with the dim color matching the background). I wanted to isolate the issue from lighting, outlines, transparency and the molecular data.

In a four-sample non-temporal multisampling case (sampleLevel 2), reversing the contrast (dark spheres on white, light spheres on black) reverses the signed edge error. On the controlled corpus, comparing the overlay to the material-color path, the absolute mean edge error was about 17/255 at dimStrength 0.4 and 33/255 at 0.8, on both WebGL2 and WebGPU. The edge mask is derived from the unmarked grayscale control, not the output being assessed.

For an idealized source-over dim operation, with sample color C, dim coverage m and constant dim target D, averaging the samples after composition gives E[(1-m)C+mD]. Compositing the separate averages gives (1-E[m])E[C]+E[m]D. The latter minus the former is Cov(m,C) (with consistent sample weights); the actual renderer also has quantization, weighting and color-space details. This explains the sign reversal in the controlled case, without claiming this simple model describes every effect.

As a causal experiment I moved marking before accumulation in the non-temporal path, without proposing it as a production fix. All eight controlled backend/contrast/strength comparisons matched the material reference exactly (RGBA), with unchanged controls. However, the broader counter-audit showed a clear architectural cost: all 16 tested non-temporal marking-only actions became full scene redraws. Alpha-thickness cross-backend discrepancy also worsened (359 to 409 pixels by the existing comparator), while another transparency case improved. The original marking-only path was faster than a forced scene redraw in the small headless benchmark; I would not recommend replacing it unconditionally. Temporal and SMAA require separate treatment, and the controlled material reference is not an oracle for complex rendering.

Evidence (previous fork experiments):
- Controlled reproduction and intervention: https://github.com/Addey34/molstar/actions/runs/47629993642
- Complex cases: https://github.com/Addey34/molstar/actions/runs/47633745633
- Interactive comparison: https://github.com/Addey34/molstar/actions/runs/47634191024
- Original engine headless timing: https://github.com/Addey34/molstar/actions/runs/47634593710

[INSERT verified clean-upstream replay result, exact repro commit and durable visual evidence before posting. Do not post this placeholder.]

Would this isolated fixture and analysis be useful as a regression test / starting point for investigating the edge-coverage composition while retaining the marking-only redraw path? I'm happy to keep the investigation focused on the approach you prefer.

## Publication gate (internal, remove before posting)
- Reproduction CI succeeds on exact upstream parent, and logs verify all eight pairs.
- Confirm current issue status, existing replies and upstream source changes; don't duplicate the maintainer's hypothesis or claim a general fix.
- Verify artifact contents/images independently if available, or explicitly state only CI report is verified. Provide stable fork repro instructions instead of relying exclusively on expiring artifacts.
- User reviews final text before publication. No contact on #2090.
