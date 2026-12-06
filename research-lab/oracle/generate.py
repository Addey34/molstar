"""Generate independent CIF Core numerical references with pinned Gemmi."""
import json
import sys
import gemmi

assert gemmi.__version__ == "0.7.5"
cells = [
    (10, 20, 30, 90, 90, 90),
    (10, 20, 30, 90, 90, 60),
    (8.5, 11.25, 16.75, 74, 83, 107),
    (7.2, 9.4, 12.6, 105, 100, 110),
]
points = [(0.2, 0.3, 0.4), (0.4, 0.5, 0.6), (-0.1, 0.75, 1.2)]
cases = []
for ci, params in enumerate(cells):
    cell = gemmi.UnitCell(*params)
    for label, field, name in [
        ("compact", "_symmetry_space_group_name_H-M P-1", "P-1"),
        ("spaced", "_symmetry_space_group_name_H-M 'P -1'", "P -1"),
        ("alternate", "_space_group_name_H-M_alt P-1", "P-1"),
        ("numeric", "_symmetry_Int_Tables_number 2", "P -1"),
        ("identity", "_symmetry_space_group_name_H-M 'P 1'", "P 1"),
    ]:
        sg = gemmi.find_spacegroup_by_name(name)
        assert sg is not None, name
        assert sg.number == (1 if label == "identity" else 2)
        cif = "data_oracle\n" + field + "\n"
        for key, value in zip(("length_a", "length_b", "length_c", "angle_alpha", "angle_beta", "angle_gamma"), params):
            cif += f"_cell_{key} {value}\n"
        cif += "loop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\n"
        for i, point in enumerate(points):
            cif += f"C{i+1} C " + " ".join(map(str, point)) + "\n"
        xyz = []
        for point in points:
            pos = cell.orthogonalize(gemmi.Fractional(*point))
            xyz.append([pos.x, pos.y, pos.z])
        cases.append({
            "id": f"cell-{ci}-{label}", "cif": cif, "size": list(params[:3]),
            "volume": cell.volume, "number": sg.number, "xyz": xyz,
            "operators": sorted([list(op.apply_to_xyz(list(points[0]))) for op in sg.operations()]),
        })
with open(sys.argv[1], "w", encoding="utf-8") as f:
    json.dump({"gemmi": gemmi.__version__, "point": list(points[0]), "cases": cases}, f, indent=2, allow_nan=False)
print(f"Gemmi {gemmi.__version__}: generated {len(cases)} cases, {len(cases)*len(points)} reference atom positions")
