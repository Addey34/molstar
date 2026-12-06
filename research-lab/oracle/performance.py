"""Generate physically consistent explicit-operation CIF probes, with Gemmi reference."""
import json
import sys
import gemmi

assert gemmi.__version__ == "0.7.5"
groups = [
    ("inversion", "-P 1", (10,20,30,74,83,107), 2),
    ("orthorhombic", "P 2ac 2ab", (10,20,30,90,90,90), 4),
    ("hexagonal-R", "R 3", (10,10,16,90,90,120), 9),
    ("cubic-F", "-F 4 2 3", (10,10,10,90,90,90), 192),
    ("cubic-origin2", "-F 4vw 2vw 3", (10,10,10,90,90,90), 192),
]
cases=[]
for name,hall,params,count in groups:
    sg=gemmi.symops_from_hall(hall)
    assert len(sg)==count,(name,len(sg))
    cell=gemmi.UnitCell(*params)
    point=cell.orthogonalize(gemmi.Fractional(.13,.27,.41))
    keys=sorted(",".join(str(n) for n in [v for row in op.rot for v in row]+[v%24 for v in op.tran]) for op in sg)
    text="data_perf\nloop_\n_space_group_symop_operation_xyz\n"+"\n".join("'"+op.triplet()+"'" for op in sg)+"\n"
    for k,v in zip(("length_a","length_b","length_c","angle_alpha","angle_beta","angle_gamma"),params):
        text+=f"_cell_{k} {v}\n"
    text+="loop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nC1 C 0.13 0.27 0.41\n"
    cases.append(dict(id=name,cif=text,count=count,size=list(params[:3]),volume=cell.volume,xyz=[point.x,point.y,point.z],operators=keys))
with open(sys.argv[1],"w",encoding="utf-8") as file:
    json.dump(cases,file,allow_nan=False)
print("Gemmi operation counts:",[(c["id"],c["count"]) for c in cases])
