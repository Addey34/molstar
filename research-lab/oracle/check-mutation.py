"""Require precise failure counts for two deliberately incorrect source variants."""
import json
import sys
report = json.load(open(sys.argv[1], encoding="utf-8"))
assert report["numTotalTests"] == 9, report.get("numTotalTests")
assert report["numFailedTests"] == 3, report.get("numFailedTests")
assert report["numPassedTests"] == 6, report.get("numPassedTests")
failed = []
for suite in report["testResults"]:
    for test in suite["assertionResults"]:
        if test["status"] == "failed":
            failed.append(test["title"])
            assert any("AssertionError" in m for m in test["failureMessages"])
assert sorted(failed) == sorted(["compact name", "alternate field", "preserves nonorthogonal coordinates and volume"]), failed
print("Mutation killed: exactly three expected scientific test failures")
