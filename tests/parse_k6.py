"""Ringkas hasil k6 (tests/results_k6_N.json) ke tabel Markdown untuk README."""
import json
import os

max_vus = int(os.environ.get("MAX_VUS", "50"))
ramp = "10 → %d → %d" % (round(max_vus * 0.6), max_vus)

print("| Replika | VUs (ramp-up) | Throughput (RPS) | p(95) latency | Error rate |")
print("|---:|---|---:|---:|---:|")

for n in (1, 2, 3):
    path = "tests/results_k6_%d.json" % n
    if not os.path.exists(path):
        continue
    metrics = json.load(open(path, encoding="utf-8"))["metrics"]
    # Format summary-export k6: metrik bersifat flat (bukan bersarang di "values").
    rps = metrics["http_reqs"]["rate"]
    p95 = metrics["http_req_duration"]["p(95)"]
    failed = metrics["http_req_failed"]["value"] * 100
    print("| %d | %s | %.2f | %.2f ms | %.2f%% |" % (n, ramp, rps, p95, failed))
