"""Print score distribution and a few breakdowns for the given scans: python -m spikes.check_scores 2,3"""
import sys

from backend import app

ids = [int(x) for x in sys.argv[1].split(",")]
items = app._items(ids)
print("balanced:", app.config()["balanced_point"])
print("total", len(items), "| data>=40:", sum(1 for k in items if k["completeness"]["score"] >= 40))
for k in sorted(items, key=lambda k: -k["match"]["score"])[:5] + sorted(items, key=lambda k: k["completeness"]["score"])[:3]:
    print(f"{k['match']['score']:3} {k['completeness']['score']:3} {k['name'][:38]:38} {k['match']['parts']} {k['completeness']['parts']}")
