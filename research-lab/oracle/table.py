"""Audit compact alias compatibility independently with Gemmi 0.7.5."""
import json
import re
import sys
import gemmi

assert gemmi.__version__ == "0.7.5"
source = open(sys.argv[1], encoding="utf-8").read()
entries = []
for m in re.finditer(r"^\s*\[(\d+),\s*(\d+),\s*\[([^\]]+)\]", source, re.M):
    entries.append((int(m[1]), int(m[2]), re.findall(r"'([^']+)'", m[3])))
assert len(entries) == 540
keys = {}
for i, (_, _, names) in enumerate(entries):
    for name in names:
        keys.setdefault(name.replace(" ", ""), set()).add(i)

def ops(sg):
    result = []
    for op in sg.operations():
        assert op.DEN == 24
        result.append(",".join(str(n) for n in [v for row in op.rot for v in row] + [v % 24 for v in op.tran]))
    return sorted(result)

refs = {}
for key, ids in sorted(keys.items()):
    if len(ids) != 1:
        continue
    idx = next(iter(ids))
    ita, ccp4, names = entries[idx]
    sg = gemmi.find_spacegroup_by_name(key)
    refs[key] = {"ita": ita, "canonical": names[0], "gemmiNumber": sg.number if sg else None,
                 "gemmiName": sg.xhm() if sg else None, "operators": ops(sg) if sg else None}
assert len(keys) == 587 and len(refs) == 554
with open(sys.argv[2], "w", encoding="utf-8") as file:
    json.dump(refs, file, indent=2, allow_nan=False)
print(f"Gemmi {gemmi.__version__}: {len(refs)} unique compact aliases, {sum(r['operators'] is not None for r in refs.values())} recognized")
