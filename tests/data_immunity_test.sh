#!/usr/bin/env bash
# Uji Data Immunity: tiket tetap ada setelah backend dihapus paksa.
set -euo pipefail

cd "$(dirname "$0")/.."
BASE="${BASE_URL:-http://localhost:8081}"

TOKEN=$(curl -sf -X POST "$BASE/api/login" \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"admin123"}' \
  | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
AUTH="Authorization: Bearer $TOKEN"

echo "--- 1. Buat tiket uji ---"
CREATE=$(curl -sf -X POST "$BASE/api/tickets" -H "$AUTH" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Uji persistensi data","reporter":"Tim QC","unit":"Lab A","priority":"Low"}')
ID=$(printf '%s' "$CREATE" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
echo "Tiket dibuat: $ID"

echo "--- 2. Hapus paksa semua replika backend ---"
docker compose ps -q backend | xargs -r docker rm -f

echo "--- 3. Bangun ulang 2 replika ---"
docker compose up -d --scale backend=2
sleep 4

echo "--- 4. Verifikasi data masih utuh (token tetap valid) ---"
curl -sf -H "$AUTH" "$BASE/api/tickets/$ID"
echo
curl -sf "$BASE/health"
echo
echo "DATA_IMMUNITY_OK"
