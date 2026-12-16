#!/usr/bin/env bash
# Smoke test alur CRUD + workflow lewat Nginx (port 8081).
set -euo pipefail

BASE="${BASE_URL:-http://localhost:8081}"

echo "--- GET /health ---"
curl -sf "$BASE/health"
echo

echo "--- POST /api/tickets ---"
CREATE=$(curl -sf -X POST "$BASE/api/tickets" \
  -H 'Content-Type: application/json' \
  -d '{"title":"WiFi Lab R404 tidak bisa konek","reporter":"Mahasiswa A","unit":"Lab R404","priority":"High"}')
echo "$CREATE"
ID=$(printf '%s' "$CREATE" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')

echo "--- GET /api/tickets?priority=High ---"
curl -sf "$BASE/api/tickets?priority=High"
echo

echo "--- PUT /api/tickets/$ID/progress (x2) ---"
curl -sf -X PUT "$BASE/api/tickets/$ID/progress"
echo
curl -sf -X PUT "$BASE/api/tickets/$ID/progress"
echo

echo "--- DELETE /api/tickets/$ID ---"
curl -sf -X DELETE "$BASE/api/tickets/$ID"
echo

echo "--- GET /api/tickets/$ID (harus 404) ---"
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/api/tickets/$ID"
