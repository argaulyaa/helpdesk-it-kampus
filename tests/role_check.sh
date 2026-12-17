#!/usr/bin/env bash
# Verifikasi pembatasan role lewat HTTP (reporter vs admin).
set -euo pipefail
BASE="${BASE_URL:-http://localhost:8081}"

login() {
  curl -sf -X POST "$BASE/api/login" -H 'Content-Type: application/json' \
    -d "{\"username\":\"$1\",\"password\":\"$2\"}" \
    | sed -n 's/.*"token":"\([^"]*\)".*/\1/p'
}

RT=$(login reporter reporter123)
AT=$(login admin admin123)
RA="Authorization: Bearer $RT"
AA="Authorization: Bearer $AT"

echo "--- reporter buat tiket ---"
CREATE=$(curl -sf -X POST "$BASE/api/tickets" -H "$RA" -H 'Content-Type: application/json' \
  -d '{"title":"Cek hak akses reporter","reporter":"Reporter A","unit":"Lab B","priority":"Medium"}')
ID=$(printf '%s' "$CREATE" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
echo "$ID"

echo "--- reporter lihat daftar (hanya punya sendiri) ---"
curl -sf -H "$RA" "$BASE/api/tickets" | sed -n 's/.*"count":\([0-9]*\).*/count=\1/p'

echo "--- reporter coba ubah status (harus 403) ---"
curl -s -o /dev/null -w '%{http_code}\n' -X PUT -H "$RA" "$BASE/api/tickets/$ID/progress"

echo "--- reporter coba hapus (harus 403) ---"
curl -s -o /dev/null -w '%{http_code}\n' -X DELETE -H "$RA" "$BASE/api/tickets/$ID"

echo "--- admin ubah status (harus 200) ---"
curl -s -o /dev/null -w '%{http_code}\n' -X PUT -H "$AA" "$BASE/api/tickets/$ID/progress"

echo "--- admin hapus (harus 200) ---"
curl -s -o /dev/null -w '%{http_code}\n' -X DELETE -H "$AA" "$BASE/api/tickets/$ID"
