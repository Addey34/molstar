## Core: faster Gaussian density

- Skip rows outside each atom's density cutoff in the CPU Gaussian density calculation, keeping the density and atom IDs unchanged (1CBS and 7QPD at 1 and 0.5 Å: 10–20% less median density calculation time in a Linux Node.js benchmark).
