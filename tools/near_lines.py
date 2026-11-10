#!/usr/bin/env python3
"""List lines in a topic's wordings that are near-copies (>= 0.6) of a line in another wording.
Usage: python3 tools/near_lines.py <topic> [P1|P2|all] [wording numbers...]"""
import json, sys, re, difflib, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
topic = sys.argv[1]
scope = sys.argv[2] if len(sys.argv) > 2 else "all"
only = set(int(x) for x in sys.argv[3:])
norm = lambda t: re.sub(r"[^a-z0-9 ]", "", t.lower()).split()
allv = []
for g in ("1", "2"):
    p = os.path.join(ROOT, "lib", "presets", "src", f"{topic}.g{g}.json")
    if os.path.exists(p):
        for i, v in enumerate(json.load(open(p))["variants"], 1):
            allv.append((f"P{g}", i, [(h, l) for h, part in enumerate(v) for l in part]))
counts = {}
for g, n, lines in allv:
    if (scope != "all" and g != scope) or (only and n not in only):
        continue
    hits = []
    for h, l in lines:
        best = (0, None)
        for g2, n2, other in allv:
            if (g2, n2) == (g, n):
                continue
            for h2, l2 in other:
                r = difflib.SequenceMatcher(None, norm(l), norm(l2), autojunk=False).ratio()
                if r > best[0]:
                    best = (r, f"{g2}#{n2}")
        if best[0] >= 0.6:
            hits.append((best[0], best[1], l))
    counts[f"{g}#{n}"] = len(hits)
    if "-v" in sys.argv or only:
        print(f"--- {g}#{n}: {len(hits)} near-copy lines")
        for r, who, l in sorted(hits, reverse=True):
            print(f"  {r:.2f} ~{who}: {l[:110]}")
print(counts)
