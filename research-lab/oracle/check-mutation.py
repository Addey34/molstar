"""Check variant-specific expected scientific assertion failures."""
import json
import sys

with open(sys.argv[1], encoding="utf-8") as file:
    report = json.load(file)
variant = sys.argv[2]
assert variant in ("removed", "wrong-group"), variant
expected = ["compact name", "alternate field"]
# The nonorthogonal case checks geometry, which P 1 preserves, but removal collapses.
if variant == "removed":
    expected.append("preserves nonorthogonal coordinates and volume")
assert report["numTotalTests"] == 9, report.get("numTotalTests")
assert report["numFailedTests"] == len(expected), report.get("numFailedTests")
assert report["numPassedTests"] == 9 - len(expected), report.get("numPassedTests")
failed = []
for suite in report["testResults"]:
    for test in suite["assertionResults"]:
        if test["status"] == "failed":
            failed.append(test["title"])
            assert any("AssertionError" in message for message in test["failureMessages"])
assert sorted(failed) == sorted(expected), failed
print(f"Mutation {variant} killed: {len(expected)} expected scientific test failures")
