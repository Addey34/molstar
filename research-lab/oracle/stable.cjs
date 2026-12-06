// Compare the published v5 package with the same independent synthetic and real references.
// Run from an isolated npm installation; emit summary only, not the CCDC data.
const fs = require('node:fs');
const { CIF } = require('molstar/lib/commonjs/mol-io/reader/cif');
const { trajectoryFromCifCore } = require('molstar/lib/commonjs/mol-model-formats/structure/cif-core');
const { ModelSymmetry } = require('molstar/lib/commonjs/mol-model-formats/structure/property/symmetry');

const oracle = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const real = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const cif = fs.readFileSync(process.argv[4], 'utf8');
const cases = [...oracle.cases, { id: 'CCDC-867861', cif, ...real }];
async function main() {
  let matches = 0, mismatches = 0;
  for (const ref of cases) {
    const parsed = await CIF.parseText(ref.cif).run();
    if (parsed.isError) throw new Error(parsed.message);
    const trajectory = await trajectoryFromCifCore(parsed.result.blocks[0]).run();
    const model = trajectory.representative;
    if (trajectory.frameCount !== 1) throw new Error('Unexpected frame count');
    const sg = ModelSymmetry.Provider.get(model)?.spacegroup;
    if (!sg) throw new Error('Missing symmetry');
    const { x, y, z } = model.atomicConformation;
    const targetCount = ref.atoms ? Object.keys(ref.atoms).length : ref.xyz.length;
    const checks = {
      dimensions: ref.size.every((n, i) => Math.abs(n - sg.cell.size[i]) < 1e-8),
      group: sg.num === ref.number,
      volume: Math.abs(sg.cell.volume - ref.volume) < 1e-6,
      operators: sg.operators.length === (ref.atoms ? ref.operators : ref.operators.length),
      coordinates: x.length === targetCount,
    };
    for (let i = 0; i < x.length && checks.coordinates; i++) {
      const target = ref.atoms ? ref.atoms[model.atomicHierarchy.atoms.label_atom_id.value(i)] : ref.xyz[i];
      checks.coordinates = !!target && [x[i], y[i], z[i]].every((n, k) => Math.abs(n - target[k]) < 5e-6);
    }
    const ok = Object.values(checks).every(Boolean);
    const expectedMismatch = ref.id.includes('-compact') || ref.id.includes('-alternate') || ref.id === 'CCDC-867861';
    console.log(JSON.stringify({ id: ref.id, ok, checks, expectedMismatch }));
    if (ok) matches++; else mismatches++;
    if (ok === expectedMismatch) process.exitCode = 1;
  }
  console.log(JSON.stringify({ version: require('molstar/package.json').version, matches, mismatches, total: cases.length }));
}
main().catch(e => { console.error(e); process.exitCode = 1; });
