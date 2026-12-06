"""Compare the existing CCDC fixture locally, preserving its original provenance."""
import json
import sys
import gemmi

assert gemmi.__version__ == "0.7.5"
block = gemmi.cif.read_file(sys.argv[1]).sole_block()
def value(key):
    return gemmi.cif.as_number(block.find_value("_cell_" + key))
params = [value(k) for k in ("length_a", "length_b", "length_c", "angle_alpha", "angle_beta", "angle_gamma")]
cell = gemmi.UnitCell(*params)
name = gemmi.cif.as_string(block.find_value("_symmetry_space_group_name_H-M"))
assert name == "P-1", name
group = gemmi.find_spacegroup_by_name(name)
assert group is not None and group.number == 2
rows = block.find(["_atom_site_label", "_atom_site_fract_x", "_atom_site_fract_y", "_atom_site_fract_z"])
atoms = {}
for row in rows:
    label = gemmi.cif.as_string(row[0])
    assert label not in atoms, label
    pos = cell.orthogonalize(gemmi.Fractional(*(gemmi.cif.as_number(v) for v in list(row)[1:])))
    atoms[label] = [pos.x, pos.y, pos.z]
assert len(atoms) > 0
with open(sys.argv[2], "w", encoding="utf-8") as f:
    json.dump({"size": params[:3], "volume": cell.volume, "number": group.number,
               "operators": len(group.operations()), "atoms": atoms}, f, allow_nan=False)
print(f"CCDC 867861: Gemmi parsed {len(atoms)} unique atom labels; group {group.number}")
