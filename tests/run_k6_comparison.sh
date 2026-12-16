#!/usr/bin/env bash
# Uji performa 1 vs 2 vs 3 replika dengan Grafana k6.
set -euo pipefail

cd "$(dirname "$0")/.."
mkdir -p results

for N in 1 2 3; do
  echo "=== Skala backend = $N ==="
  docker compose up -d --scale "backend=$N" >/dev/null
  sleep 6

  # --user root agar k6 bisa menulis summary ke volume tests/ (owned by ubuntu).
  # '|| true' karena threshold yang terlampaui membuat k6 keluar dengan kode 1;
  # hasil tetap ingin kita catat untuk perbandingan 1 vs N replika.
  docker run --rm --network=host --user root \
    -e BASE_URL=http://localhost:8081 \
    -e MAX_VUS="${MAX_VUS:-50}" \
    -v "$PWD/tests:/tests" \
    grafana/k6 run /tests/stress_test.js \
    --summary-export "/tests/results_k6_${N}.json" \
    2>&1 | tee "results/k6_${N}.txt" || true
done

echo
echo "=== Ringkasan ==="
python3 tests/parse_k6.py
