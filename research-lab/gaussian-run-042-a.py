"""Run the native real-structure experiment in a dedicated clean checkout.

No upstream writes, no external service calls beyond ordinary dependency setup
performed separately, no credentials. Restore the exact input source in finally.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import statistics
import subprocess
import sys

BASE = "a1748dced5c8643b5d4f22285d1543de0ba35408"
SOURCE = "packages/core/src/math/geometry/gaussian-density/cpu.ts"
TEST = "tests/src/benchmark/gaussian-pruning-042.test.ts"
SOURCE_BLOB = "a904ff0e00c232a92294856bdfb3782d5cabb03e"
ANCHOR = b"          const dxySq = dx * dx + dy * dy;"
FILES = ("1cbs_updated.cif", "7qpd.fw2.cif")
SCHEDULE = ("original", "rows", "rows", "original")

def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args], text=True).strip()

def stats(xs):
    m = statistics.median(xs)
    return dict(n=len(xs), median=m, min=min(xs), max=max(xs),
                mad=statistics.median(abs(x-m) for x in xs))

def run():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--repo", required=True, type=Path)
    p.add_argument("--output", required=True, type=Path)
    args = p.parse_args()
    repo = args.repo.resolve()
    out = args.output.resolve()
    if out == repo or repo in out.parents:
        raise SystemExit("Output must be outside the checkout")
    if git(repo, "status", "--porcelain"):
        raise SystemExit("Dedicated checkout must be clean")
    if git(repo, "rev-parse", "HEAD^") != BASE:
        raise SystemExit("Unexpected upstream parent")
    source = repo / SOURCE
    original = source.read_bytes()
    if git(repo, "hash-object", SOURCE) != SOURCE_BLOB or original.count(ANCHOR) != 1:
        raise SystemExit("Unexpected source")
    pnpm = shutil.which("pnpm.cmd") if os.name == "nt" else shutil.which("pnpm")
    if not pnpm:
        raise SystemExit("pnpm missing; install declared dependencies in this checkout first")
    if not (repo / "node_modules").is_dir():
        raise SystemExit("Dependencies missing; run pnpm install --frozen-lockfile first")
    out.mkdir(parents=True, exist_ok=False)
    (out / "environment.json").write_text(json.dumps({
        "head": git(repo, "rev-parse", "HEAD"), "base": BASE, "source": SOURCE_BLOB,
        "node": subprocess.check_output(["node", "--version"], text=True).strip(),
        "platform": sys.platform, "schedule": SCHEDULE,
        "fixtures": {f: hashlib.sha256((repo/"data/examples"/f).read_bytes()).hexdigest() for f in FILES},
    }, indent=2))
    results = {}
    try:
        for index, variant in enumerate(SCHEDULE):
            candidate = original
            if variant == "rows":
                newline = b"\r\n" if b"\r\n" in original else b"\n"
                candidate = original.replace(ANCHOR, ANCHOR + newline + b"          if (dxySq > r2sq) continue;")
            source.write_bytes(candidate)
            (out / f"{index}-{variant}.sha256").write_text(hashlib.sha256(candidate).hexdigest())
            commands = [
                ("quick", [pnpm, "test:unit", "packages/core/src/math/geometry/_test/gaussian-density.test.ts",
                           "packages/core/src/math/geometry/marching-cubes/_test/algorithm.test.ts", "--mode", "pr", "--maxWorkers=1"]),
                ("timing", [pnpm, "test:unit", TEST, "--mode", "heavy", "--maxWorkers=1", "--reporter=verbose"]),
            ]
            for name, cmd in commands:
                log = out / f"{index}-{variant}-{name}.log"
                with log.open("w", encoding="utf-8") as handle:
                    process = subprocess.Popen(cmd, cwd=repo, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                               text=True, encoding="utf-8", errors="replace")
                    for line in process.stdout:
                        print(line, end="", flush=True)
                        handle.write(line)
                    if process.wait():
                        raise RuntimeError(f"{variant} {name} failed, see {log}")
            rows = {}
            for line in (out / f"{index}-{variant}-timing.log").read_text(encoding="utf-8").splitlines():
                marker = "LAB gaussian042 row "
                if marker not in line: continue
                # Vitest's stdout content is plain JSON with the verbose reporter.
                record = json.loads(line.split(marker,1)[1])
                key = (record["file"],record["resolution"])
                assert key not in rows and len(record["rows"]) == 4
                assert all(x["densityMs"] > 0 and x["meshMs"] > 0 for x in record["rows"])
                rows[key] = record
            assert set(rows) == {(f,r) for f in FILES for r in (1,0.5)}
            results[index] = rows
    finally:
        source.write_bytes(original)
    if git(repo, "status", "--porcelain"):
        raise RuntimeError("Unexpected checkout changes after restoring source")
    summary = []
    for key, reference in results[0].items():
        assert all(rows[key]["signature"] == reference["signature"] and rows[key]["atoms"] == reference["atoms"]
                   for rows in results.values()), key
        a = [x for i in (0,3) for x in results[i][key]["rows"]]
        b = [x for i in (1,2) for x in results[i][key]["rows"]]
        item = dict(file=key[0],resolution=key[1],atoms=reference["atoms"],signature=reference["signature"],
                    original=stats([x["densityMs"] for x in a]),rows=stats([x["densityMs"] for x in b]),
                    originalTotal=stats([x["densityMs"]+x["meshMs"] for x in a]),
                    rowsTotal=stats([x["densityMs"]+x["meshMs"] for x in b]),
                    raw=[dict(process=i,variant=SCHEDULE[i],rows=results[i][key]["rows"]) for i in range(4)])
        summary.append(item)
        print("LAB gaussian042 summary",json.dumps(item))
    (out/"summary.json").write_text(json.dumps(dict(cases=summary,measurements=64,exact=True),indent=2))
    print("LAB gaussian042 complete: 4 cases, 64 measured computations, matching signatures, clean checkout")

if __name__ == "__main__":
    run()
