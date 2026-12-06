"""Generate independent geometry/setting controls; real fixture is used in place."""
import json
import sys
import gemmi

assert gemmi.__version__ == "0.7.5"
cases = []
def add(id, fields, hall, params, classification):
    cell = gemmi.UnitCell(*params)
    point = cell.orthogonalize(gemmi.Fractional(0.13,0.27,0.41))
    ops = gemmi.symops_from_hall(hall)
    keys = sorted(",".join(str(n) for n in [v for row in op.rot for v in row]+[v%24 for v in op.tran]) for op in ops)
    text = "data_probe\n"+fields+"\n"
    for key,v in zip(("length_a","length_b","length_c","angle_alpha","angle_beta","angle_gamma"),params):
        text += f"_cell_{key} {v}\n"
    text += "loop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nC1 C 0.13 0.27 0.41\n"
    cases.append(dict(id=id,cif=text,classification=classification,size=list(params[:3]),volume=cell.volume,
                      xyz=[point.x,point.y,point.z],operators=keys))
p1=(10,20,30,74,83,107)
h=(10,10,16,90,90,120)
orth=(10,20,30,90,90,90)
add("legacy-p1","_symmetry_space_group_name_H-M 'P 1'","P 1",p1,"control")
add("legacy-p-minus-one","_symmetry_space_group_name_H-M 'P -1'","-P 1",p1,"control")
add("compact-p-minus-one","_symmetry_space_group_name_H-M P-1","-P 1",p1,"control")
add("hall-p-minus-one","_space_group_name_Hall '-P 1'","-P 1",p1,"explicit")
add("ops-reversed","loop_\n_space_group_symop_operation_xyz\n'-x,-y,-z'\n'x,y,z'","-P 1",p1,"explicit")
add("ops-lattice-shift","loop_\n_space_group_symop_operation_xyz\n'x+1,y,z'\n'-x,-y,-z'","-P 1",p1,"explicit")
add("missing-number","_space_group_IT_number ?\n_space_group_name_H-M_alt 'P -1'","-P 1",p1,"missing")
add("missing-full-name","_symmetry_space_group_name_H-M ?\n_space_group_name_H-M_alt 'P -1'","-P 1",p1,"missing")
add("missing-hall","_space_group_name_Hall ?\n_space_group_name_H-M_alt 'P -1'","-P 1",p1,"missing")
add("origin-1","_space_group_IT_number 48\n_space_group_name_Hall 'P 2 2 -1n'","P 2 2 -1n",orth,"origin")
add("origin-2","_space_group_IT_number 48\n_space_group_name_Hall '-P 2ab 2bc'","-P 2ab 2bc",orth,"origin")
add("exact-h","_space_group_name_Hall 'R 3'","R 3",h,"metric")
add("rounded-h-small","_space_group_name_Hall 'R 3'","R 3",(10,10.00001,16,90,90,120),"metric")
add("rounded-h-medium","_space_group_name_Hall 'R 3'","R 3",(10,10.001,16,90,90,120),"metric")
add("rounded-h-angle","_space_group_name_Hall 'R 3'","R 3",(10,10,16,90,90,119.999),"metric")
with open(sys.argv[1],"w",encoding="utf-8") as file:
    json.dump(cases,file,allow_nan=False)
print(f"Generated {len(cases)} synthetic differential cases")
