#!/usr/bin/env bash
# Simulasi event push GitHub ke endpoint webhook Jenkins (tanpa internet).
set -euo pipefail

BASE="${JENKINS_URL:-http://localhost:8090}"
PAYLOAD="$(dirname "$0")/webhook_payload.json"

curl -s -o /dev/null -w 'HTTP %{http_code}\n' \
  -X POST \
  -H 'Content-Type: application/json' \
  -H 'X-GitHub-Event: push' \
  -H 'X-GitHub-Delivery: uas-helpdesk-demo' \
  --data-binary "@$PAYLOAD" \
  "$BASE/github-webhook/"
