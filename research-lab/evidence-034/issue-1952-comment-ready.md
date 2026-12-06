Hi,

I investigated the coverage-compositing hypothesis in this issue using a controlled, synthetic scene: a selected box and unmarked, unlit spheres, with the dim color matching the background.

On upstream commit `fa0d0974`, four-sample non-temporal multisampling (`sampleLevel: 2`) reproduces an edge error whose sign reverses with contrast. The mean absolute edge error, compared with the material-color path, is about 17/255 at dimStrength 0.4 and 33/255 at 0.8, in both WebGL2 and WebGPU.

In an idealized source-over model with consistent sample weights, separate averaging of color C and coverage m loses their covariance: (1−E[m])E[C]+E[m]D − E[(1−m)C+mD] = Cov(m,C).

As a diagnostic intervention, applying marking before sample accumulation eliminates the error in all eight controlled comparisons (zero differing RGBA pixels). Controls and material references remain unchanged. I downloaded and independently rechecked the 48 rendered targets from CI.

However, this is **not a proposed production fix**: the intervention also replaces the existing marking-only redraw with a full scene redraw in all 16 tested non-temporal interactive actions. One complex alpha-thickness comparison also worsens. The material-color path is only a reference for this restricted fixture, and this reproduction does not establish a general fix for SMAA or temporal multisampling.

- [Minimal reproduction and instructions](https://github.com/Addey34/molstar/blob/f94033880286c53ad0de034642c672004d941c56/research-lab/graphics-upstream-repro-033.md)
- [CI reproduction](https://github.com/Addey34/molstar/actions/runs/47635173017)
- [Visual crops and independently verified results](https://github.com/Addey34/molstar/tree/lab/graphics-evidence-034/research-lab/evidence-034)
- [Interactive counter-audit](https://github.com/Addey34/molstar/actions/runs/47634191024)

The experiments and analysis were developed with ChatGPT under my direction. Would this isolated fixture and evidence be useful as a starting point for investigating the composition while preserving the marking-only redraw path?

Thank you!
