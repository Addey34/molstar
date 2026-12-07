import json,sys
from pathlib import Path
root=Path(sys.argv[1])
lane=sys.argv[2]
rows=[]
for label in ("original-a","cpu","marking","original-b"):
    r=json.loads((root/label/"report.json").read_text())
    cases=[(f["name"],t) for f in r["testResults"] for t in f["assertionResults"]]
    relevant="export-preview.test.ts" if lane=="preview-shard" else "image-gl.test.ts"
    selected=[(f,t) for f,t in cases if f.endswith(relevant)]
    # Shard allocation may change when a regression file is added: record absence, do not claim a pass.
    if lane=="native-image":
        assert selected and any(t["status"] in ("passed","failed") for f,t in selected), "native tests missing or skipped"
    failed=[dict(file=f,title=t["fullName"],messages=t.get("failureMessages",[])) for f,t in cases if t["status"]=="failed"]
    exitcodes=(root/label/"exit.txt").read_text().split()
    assert exitcodes[1]=="0" and exitcodes[0] in ("0","1")
    assert bool(failed)==(exitcodes[0]=="1"), "unexpected runner failure"
    row=dict(label=label,lane=lane,passed=r["numPassedTests"],failed=r["numFailedTests"],pending=r["numPendingTests"],selected=[dict(title=t["fullName"],status=t["status"]) for f,t in selected],failures=failed,exit=int(exitcodes[0]))
    rows.append(row)
    print("LAB fullgate001 summary",json.dumps({**row,"failures":[dict(file=f["file"],title=f["title"],message=f["messages"][0][:350] if f["messages"] else "") for f in failed]}))
(root/"summary.json").write_text(json.dumps(rows,indent=2))
