"""Compare exact Hall settings independently of ambiguous H-M name lookup."""
import json
import re
import sys
import gemmi

assert gemmi.__version__ == "0.7.5"
source = open(sys.argv[1], encoding="utf-8").read()
# The generated source uses single-quoted strings. Hall strings can contain
# escaped apostrophes; decode only JS string escapes used by these tuples.
token = r"'((?:\\.|[^'\\])*)'"
pattern = r"^\s*\[(\d+),\s*(\d+),\s*\[([^\]]+)\],\s*" + token + r",\s*" + token + r"\],"
def unescape(s):
    return s.replace("\\'", "'").replace("\\\\", "\\")
entries = []
for m in re.finditer(pattern, source, re.M):
    names = [unescape(n) for n in re.findall(token, m[3])]
    entries.append({"ita": int(m[1]), "ccp4": int(m[2]), "names": names, "hall": unescape(m[4]), "basis": unescape(m[5])})
assert len(entries) == 540, len(entries)

def ops(group):
    result = []
    for op in group:
        assert op.DEN == 24
        result.append(",".join(str(n) for n in [v for row in op.rot for v in row] + [v % 24 for v in op.tran]))
    return sorted(result)

owners = {}
for i, entry in enumerate(entries):
    for name in entry["names"]:
        owners.setdefault(name.replace(" ", ""), set()).add(i)
for entry in entries:
    try:
        gops = gemmi.symops_from_hall(entry["hall"])
        entry["operators"] = ops(gops)
        found = gemmi.find_spacegroup_by_ops(gops)
        entry["matchedIta"] = found.number if found else None
        entry["matchedName"] = found.xhm() if found else None
    except (ValueError, RuntimeError) as error:
        entry["operators"] = None
        entry["error"] = str(error)

aliases = []
for key, ids in sorted(owners.items()):
    if len(ids) != 1:
        continue
    idx = next(iter(ids))
    entry = entries[idx]
    default = gemmi.find_spacegroup_by_name(key)
    aligned = None
    if entry["ita"] in (146,148,155,160,161,166,167) and key.startswith("R"):
        aligned = gemmi.find_spacegroup_by_name(key, prefer="R")
    aliases.append({
        "key": key, "index": idx,
        "defaultName": default.xhm() if default else None,
        "defaultIta": default.number if default else None,
        "defaultOps": ops(default.operations()) if default else None,
        "alignedName": aligned.xhm() if aligned else None,
        "alignedOps": ops(aligned.operations()) if aligned else None,
    })
assert len(aliases) == 554
with open(sys.argv[2], "w", encoding="utf-8") as file:
    json.dump({"entries": entries, "aliases": aliases}, file, allow_nan=False)
print(f"Hall oracle generated {len(entries)} settings; {sum(e['operators'] is not None for e in entries)} parsed; {len(aliases)} unique compact aliases")
