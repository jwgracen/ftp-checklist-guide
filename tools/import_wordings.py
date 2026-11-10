#!/usr/bin/env python3
"""Convert a plain-text wordings file into lib/presets/src/<topic>.g<N>.json.

Text format (one in-game chat line per line, blank lines ignored):
    === 2              <- wording number
    ## Opening         <- section heading, must match the topic's headings in order
    First line...
    Second line...
    ## Transmitting
    ...
Usage: python3 tools/import_wordings.py <topic> <1|2> <file.txt>
For Preset 1, wording 1 (the original script) is kept and the file supplies wordings 2 to 10.
"""
import json, os, sys

topic, group, path = sys.argv[1], sys.argv[2], sys.argv[3]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(ROOT, "lib", "presets", "src")
base = json.load(open(os.path.join(src, f"{topic}.g1.json")))
headings = base["headings"]

wordings, cur, part = [], None, None
for raw in open(path, encoding="utf-8"):
    line = raw.strip()
    if not line:
        continue
    if line.startswith("==="):
        cur = []
        wordings.append(cur)
        continue
    if line.startswith("## "):
        name = line[3:].strip()
        expected = headings[len(cur)] if len(cur) < len(headings) else None
        if name != expected:
            sys.exit(f"Wording {len(wordings)}: section '{name}' but expected '{expected}'")
        part = []
        cur.append(part)
        continue
    part.append(line)

for i, w in enumerate(wordings, 1):
    if len(w) != len(headings):
        sys.exit(f"Wording {i}: {len(w)} sections, expected {len(headings)}")

variants = ([base["variants"][0]] + wordings) if group == "1" else wordings
out = {"topic": topic, "headings": headings, "variants": variants}
json.dump(out, open(os.path.join(src, f"{topic}.g{group}.json"), "w"), indent=1, ensure_ascii=False)
print(f"{topic} preset {group}: {len(variants)} wordings, lines per wording: {[sum(len(p) for p in w) for w in variants]}")
