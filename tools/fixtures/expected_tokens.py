"""Independent token totals for transcript fixtures (data-qa reference).

Dedup by message.id across all files; on conflict keep the record with the
largest total (some duplicates are written with zeroed usage).
usage: python expected_tokens.py <dir>
"""
import glob, json, sys
best = {}
for f in sorted(glob.glob(sys.argv[1] + "/**/*.jsonl", recursive=True)):
    for line in open(f, encoding="utf-8"):
        try:
            o = json.loads(line)
        except Exception:
            continue
        m = o.get("message") if isinstance(o, dict) else None
        if o.get("type") != "assistant" or not isinstance(m, dict) or not isinstance(m.get("usage"), dict) or not m.get("id"):
            continue
        u = m["usage"]
        rec = tuple(int(u.get(k) or 0) for k in ("input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
        if m["id"] not in best or sum(rec) > sum(best[m["id"]]):
            best[m["id"]] = rec
tot = [sum(r[i] for r in best.values()) for i in range(4)]
print(json.dumps({"messages": len(best), "input": tot[0], "output": tot[1], "cache_create": tot[2], "cache_read": tot[3]}))
