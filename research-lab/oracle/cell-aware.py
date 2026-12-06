"""Generate H/R setting probes from valid cells and Gemmi's explicit settings."""
import json
import sys
import gemmi

assert gemmi.__version__ == "0.7.5"
groups = [("R 3",146),("R -3",148),("R 3 2",155),("R 3 m",160),("R 3 c",161),("R -3 m",166),("R -3 c",167)]
cells = {"H":(10,10,16,90,90,120), "R":(10,10,10,75,75,75)}
point = (0.13,0.27,0.41)
cases = []
def ops(group):
    return sorted(",".join(str(n) for n in [v for row in op.rot for v in row]+[v%24 for v in op.tran]) for op in group)
for name, number in groups:
    compact = name.replace(" ","")
    hname = "H" + name[1:]
    for setting, params in cells.items():
        cell = gemmi.UnitCell(*params)
        sg = gemmi.find_spacegroup_by_name(name+":"+setting)
        assert sg is not None and sg.number == number
        assert gemmi.find_spacegroup_by_name(name, alpha=params[3], gamma=params[5]).xhm() == sg.xhm()
        pos = cell.orthogonalize(gemmi.Fractional(*point))
        operations = "loop_\n_space_group_symop_operation_xyz\n" + "\n".join("'" + op.triplet() + "'" for op in sg.operations())
        variants = [
            ("legacy-control", "_symmetry_space_group_name_H-M '" + (hname if setting=="H" else name) + "'", "control"),
            ("compact-name", "_symmetry_space_group_name_H-M '" + compact + "'", "geometry-policy"),
            ("number-only", f"_space_group_IT_number {number}", "geometry-policy"),
            ("hall-and-number", f"_space_group_IT_number {number}\n_space_group_name_Hall '{sg.hall}'", "explicit"),
            ("hall-only", "_space_group_name_Hall '" + sg.hall + "'", "explicit"),
            ("operations-only", operations, "explicit"),
            ("hall-and-name", "_space_group_name_Hall '" + sg.hall + "'\n_space_group_name_H-M_alt '" + name + "'", "explicit"),
        ]
        for label, fields, category in variants:
            cif = "data_probe\n" + fields + "\n"
            for key, value in zip(("length_a","length_b","length_c","angle_alpha","angle_beta","angle_gamma"),params):
                cif += f"_cell_{key} {value}\n"
            cif += "loop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nC1 C " + " ".join(map(str,point)) + "\n"
            cases.append({"id":f"{number}-{setting}-{label}","category":category,"setting":setting,
                "cif":cif,"size":list(params[:3]),"angles":list(params[3:]),"volume":cell.volume,
                "xyz":[pos.x,pos.y,pos.z],"operators":ops(sg.operations()),"ita":number,
                "name":sg.xhm()})
assert len(cases)==98
with open(sys.argv[1],"w",encoding="utf-8") as file:
    json.dump(cases,file,allow_nan=False)
print(f"Gemmi {gemmi.__version__}: generated {len(cases)} valid H/R cell probes")
